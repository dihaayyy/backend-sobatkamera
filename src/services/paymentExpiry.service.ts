import type { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";
import {
  createNotification,
  resolvePaymentNotifications,
  type CreateNotificationInput,
} from "./notification.service.js";
import { invalidateProductCache } from "./productCache.service.js";
import { expireUnpaidPayment, refreshPaymentFromXendit } from "./payment.service.js";
import { rentalAmountDue } from "../utils/payment.js";
import { closeEmptyShipment } from "./shipping.service.js";

const overdueWhere = (now: Date) => ({
  status: "pending" as const,
  paid_at: null,
  payment_deadline: { lt: now },
});

type OverdueTransaction = {
  id: string;
  user_id: string;
  product_id: string;
  amount: CreateNotificationInput["amount"]; // nominal yang ditagih
  payment_id: string | null; // tagihan Xendit yang ikut dibatalkan
  payment_deadline: Date;
  quantity: number; // unit yang dikembalikan ke stok saat pesanan beli batal
};

const MAX_WAIT_FOR_XENDIT_MS = 6 * 60 * 60 * 1000;

// Mengembalikan false kalau ternyata sudah dibayar/dibatalkan/belum lewat tenggat.
const expireRental = (rental: OverdueTransaction, now: Date) =>
  prisma.$transaction(async (tx) => {
    // Cek ulang di dalam transaksi: bisa saja baru dibayar/dibatalkan
    const { count } = await tx.rentalTransaction.updateMany({
      where: { rental_transaction_id: rental.id, ...overdueWhere(now) },
      data: { status: "cancelled" },
    });
    if (count === 0) return false;

    await resolvePaymentNotifications({ rental_transaction_id: rental.id }, tx);

    await createNotification(
      {
        user_id: rental.user_id,
        product_id: rental.product_id,
        type: "payment_expired",
        transaction_type: "sewa",
        amount: rental.amount,
        rental_transaction_id: rental.id,
      },
      tx
    );

    return true;
  });

// Cancel one overdue unpaid sale and restore its sale stock
const expireSale = (sale: OverdueTransaction, now: Date) =>
  prisma.$transaction(async (tx) => {
    const { count } = await tx.saleTransaction.updateMany({
      where: { sale_transaction_id: sale.id, ...overdueWhere(now) },
      // Soft cancel (bukan hard delete seperti cancelSale) agar pembeli
      // masih bisa melihat pesanan yang dibatalkan beserta notifikasinya
      data: { status: "cancelled" },
    });
    if (count === 0) return false;

    await tx.product.update({
      where: { product_id: sale.product_id },
      data: { stok_jual: { increment: sale.quantity } },
    });

    await resolvePaymentNotifications({ sale_transaction_id: sale.id }, tx);

    const { shipment_id } = await tx.saleTransaction.findUniqueOrThrow({
      where: { sale_transaction_id: sale.id },
      select: { shipment_id: true },
    });
    if (shipment_id) await closeEmptyShipment(tx, shipment_id);

    await createNotification(
      {
        user_id: sale.user_id,
        product_id: sale.product_id,
        type: "payment_expired",
        transaction_type: "beli",
        amount: sale.amount,
        sale_transaction_id: sale.id,
      },
      tx
    );

    return true;
  });

const rentalSelect = {
  rental_transaction_id: true,
  user_id: true,
  product_id: true,
  total_harga: true,
  deposit_amount: true,
  payment_id: true,
  payment_deadline: true,
} as const;

const saleSelect = {
  quantity: true,
  sale_transaction_id: true,
  user_id: true,
  product_id: true,
  total_harga: true,
  payment_id: true,
  payment_deadline: true,
} as const;

type RentalRow = Prisma.RentalTransactionGetPayload<{ select: typeof rentalSelect }>;
type SaleRow = Prisma.SaleTransactionGetPayload<{ select: typeof saleSelect }>;

// Tagihan sewa = biaya sewa + deposit
const toOverdueRental = (rental: RentalRow): OverdueTransaction => ({
  id: rental.rental_transaction_id,
  user_id: rental.user_id,
  product_id: rental.product_id,
  amount: rentalAmountDue(rental),
  payment_id: rental.payment_id,
  payment_deadline: rental.payment_deadline!, // overdueWhere: tenggat sudah lewat, jadi tidak null
  quantity: 1,
});

const toOverdueSale = (sale: SaleRow): OverdueTransaction => ({
  id: sale.sale_transaction_id,
  user_id: sale.user_id,
  product_id: sale.product_id,
  amount: sale.total_harga,
  payment_id: sale.payment_id,
  payment_deadline: sale.payment_deadline!,
  quantity: sale.quantity,
});

const withPaymentExpiry =
  (expire: (transaction: OverdueTransaction, now: Date) => Promise<boolean>) =>
  async (transaction: OverdueTransaction, now: Date) => {
    if (transaction.payment_id) {
      const checked = await refreshPaymentFromXendit(transaction.payment_id);
      const overdueMs = now.getTime() - transaction.payment_deadline.getTime();
      if (!checked && overdueMs < MAX_WAIT_FOR_XENDIT_MS) return false; // coba lagi di sweep berikutnya
    }

    const expired = await expire(transaction, now);
    if (expired) await expireUnpaidPayment(transaction.payment_id);
    return expired;
  };
const expireRentalAndPayment = withPaymentExpiry(expireRental);
const expireSaleAndPayment = withPaymentExpiry(expireSale);

// ---- Dipanggil job tertunda (satu transaksi, tepat saat tenggat lewat) ----

export const expireRentalById = async (id: string, now = new Date()) => {
  const rental = await prisma.rentalTransaction.findFirst({
    where: { rental_transaction_id: id, ...overdueWhere(now) },
    select: rentalSelect,
  });
  if (!rental) return false;
  const expired = await expireRentalAndPayment(toOverdueRental(rental), now);
  if (expired) await invalidateProductCache(); // jadwal sewa di detail produk berubah
  return expired;
};

export const expireSaleById = async (id: string, now = new Date()) => {
  const sale = await prisma.saleTransaction.findFirst({
    where: { sale_transaction_id: id, ...overdueWhere(now) },
    select: saleSelect,
  });
  if (!sale) return false;
  const expired = await expireSaleAndPayment(toOverdueSale(sale), now);
  if (expired) await invalidateProductCache(); // stok dikembalikan
  return expired;
};

// ---- Dipanggil sweep berkala (pengaman kalau ada job yang terlewat) ----

const expireAll = async (
  transactions: OverdueTransaction[],
  expire: (transaction: OverdueTransaction, now: Date) => Promise<boolean>,
  label: string,
  now: Date
) => {
  let expired = 0;
  for (const transaction of transactions) {
    try {
      if (await expire(transaction, now)) expired++;
    } catch (error) {
      console.error(`Failed to expire ${label} ${transaction.id}:`, error);
    }
  }
  return expired;
};

// Cancel all unpaid transactions whose payment deadline has passed
export const expireOverduePayments = async (now = new Date()) => {
  const [rentals, sales] = await Promise.all([
    prisma.rentalTransaction.findMany({ where: overdueWhere(now), select: rentalSelect }),
    prisma.saleTransaction.findMany({ where: overdueWhere(now), select: saleSelect }),
  ]);

  const [expiredRentals, expiredSales] = await Promise.all([
    expireAll(
      rentals.map(toOverdueRental),
      expireRentalAndPayment,
      "rental",
      now
    ),
    expireAll(
      sales.map(toOverdueSale),
      expireSaleAndPayment,
      "sale",
      now
    ),
  ]);

  if (expiredRentals > 0 || expiredSales > 0) {
    await invalidateProductCache(); // stok dikembalikan
  }

  return { rentals: expiredRentals, sales: expiredSales };
};
