import type { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";
import {
  createNotification,
  resolvePaymentNotifications,
  type CreateNotificationInput,
} from "./notification.service.js";
import { invalidateProductCache } from "./productCache.service.js";
import { rentalAmountDue } from "../utils/payment.js";

// Transaksi yang masih menunggu konfirmasi, belum dibayar, dan tenggatnya sudah lewat.
// Transaksi "confirmed" tidak disentuh karena pemilik sudah menerima pesanannya.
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
};

// Cancel one overdue unpaid rental and restore its rental stock.
// Mengembalikan false kalau ternyata sudah dibayar/dibatalkan/belum lewat tenggat.
const expireRental = (rental: OverdueTransaction, now: Date) =>
  prisma.$transaction(async (tx) => {
    // Cek ulang di dalam transaksi: bisa saja baru dibayar/dibatalkan
    const { count } = await tx.rentalTransaction.updateMany({
      where: { rental_transaction_id: rental.id, ...overdueWhere(now) },
      data: { status: "cancelled" },
    });
    if (count === 0) return false;

    await tx.product.update({
      where: { product_id: rental.product_id },
      data: { stok_sewa: { increment: 1 } },
    });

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
      data: { stok_jual: { increment: 1 } },
    });

    await resolvePaymentNotifications({ sale_transaction_id: sale.id }, tx);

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
} as const;

const saleSelect = {
  sale_transaction_id: true,
  user_id: true,
  product_id: true,
  total_harga: true,
} as const;

type RentalRow = Prisma.RentalTransactionGetPayload<{ select: typeof rentalSelect }>;
type SaleRow = Prisma.SaleTransactionGetPayload<{ select: typeof saleSelect }>;

// Tagihan sewa = biaya sewa + deposit
const toOverdueRental = (rental: RentalRow): OverdueTransaction => ({
  id: rental.rental_transaction_id,
  user_id: rental.user_id,
  product_id: rental.product_id,
  amount: rentalAmountDue(rental),
});

const toOverdueSale = (sale: SaleRow): OverdueTransaction => ({
  id: sale.sale_transaction_id,
  user_id: sale.user_id,
  product_id: sale.product_id,
  amount: sale.total_harga,
});

// ---- Dipanggil job tertunda (satu transaksi, tepat saat tenggat lewat) ----

export const expireRentalById = async (id: string, now = new Date()) => {
  const rental = await prisma.rentalTransaction.findFirst({
    where: { rental_transaction_id: id, ...overdueWhere(now) },
    select: rentalSelect,
  });
  if (!rental) return false;
  const expired = await expireRental(toOverdueRental(rental), now);
  if (expired) await invalidateProductCache(); // stok dikembalikan
  return expired;
};

export const expireSaleById = async (id: string, now = new Date()) => {
  const sale = await prisma.saleTransaction.findFirst({
    where: { sale_transaction_id: id, ...overdueWhere(now) },
    select: saleSelect,
  });
  if (!sale) return false;
  const expired = await expireSale(toOverdueSale(sale), now);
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
      expireRental,
      "rental",
      now
    ),
    expireAll(
      sales.map(toOverdueSale),
      expireSale,
      "sale",
      now
    ),
  ]);

  if (expiredRentals > 0 || expiredSales > 0) {
    await invalidateProductCache(); // stok dikembalikan
  }

  return { rentals: expiredRentals, sales: expiredSales };
};
