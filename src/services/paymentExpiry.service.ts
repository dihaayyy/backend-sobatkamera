import prisma from "../config/prisma.js";
import {
  createNotification,
  resolvePaymentNotifications,
} from "./notification.service.js";

// Transaksi yang masih menunggu konfirmasi, belum dibayar, dan tenggatnya sudah lewat.
// Transaksi "confirmed" tidak disentuh karena pemilik sudah menerima pesanannya.
const overdueWhere = (now: Date) => ({
  status: "pending" as const,
  paid_at: null,
  payment_deadline: { lt: now },
});

// Cancel overdue unpaid rentals and restore their rental stock
const expireOverdueRentals = async (now: Date) => {
  const rentals = await prisma.rentalTransaction.findMany({
    where: overdueWhere(now),
    select: {
      rental_transaction_id: true,
      user_id: true,
      product_id: true,
      total_harga: true,
    },
  });

  let expired = 0;
  for (const rental of rentals) {
    try {
      const cancelled = await prisma.$transaction(async (tx) => {
        // Cek ulang di dalam transaksi: bisa saja baru dibayar/dibatalkan sejak findMany
        const { count } = await tx.rentalTransaction.updateMany({
          where: {
            rental_transaction_id: rental.rental_transaction_id,
            ...overdueWhere(now),
          },
          data: { status: "cancelled" },
        });
        if (count === 0) return false;

        await tx.product.update({
          where: { product_id: rental.product_id },
          data: { stok_sewa: { increment: 1 } },
        });

        await resolvePaymentNotifications(
          { rental_transaction_id: rental.rental_transaction_id },
          tx
        );

        await createNotification(
          {
            user_id: rental.user_id,
            product_id: rental.product_id,
            type: "payment_expired",
            transaction_type: "sewa",
            amount: rental.total_harga,
            rental_transaction_id: rental.rental_transaction_id,
          },
          tx
        );

        return true;
      });

      if (cancelled) expired++;
    } catch (error) {
      console.error(
        `Failed to expire rental ${rental.rental_transaction_id}:`,
        error
      );
    }
  }

  return expired;
};

// Cancel overdue unpaid sales and restore their sale stock
const expireOverdueSales = async (now: Date) => {
  const sales = await prisma.saleTransaction.findMany({
    where: overdueWhere(now),
    select: {
      sale_transaction_id: true,
      user_id: true,
      product_id: true,
      total_harga: true,
    },
  });

  let expired = 0;
  for (const sale of sales) {
    try {
      const cancelled = await prisma.$transaction(async (tx) => {
        // Cek ulang di dalam transaksi: bisa saja baru dibayar/dibatalkan sejak findMany
        const { count } = await tx.saleTransaction.updateMany({
          where: {
            sale_transaction_id: sale.sale_transaction_id,
            ...overdueWhere(now),
          },
          // Soft cancel (bukan hard delete seperti cancelSale) agar pembeli
          // masih bisa melihat pesanan yang dibatalkan beserta notifikasinya
          data: { status: "cancelled" },
        });
        if (count === 0) return false;

        await tx.product.update({
          where: { product_id: sale.product_id },
          data: { stok_jual: { increment: 1 } },
        });

        await resolvePaymentNotifications(
          { sale_transaction_id: sale.sale_transaction_id },
          tx
        );

        await createNotification(
          {
            user_id: sale.user_id,
            product_id: sale.product_id,
            type: "payment_expired",
            transaction_type: "beli",
            amount: sale.total_harga,
            sale_transaction_id: sale.sale_transaction_id,
          },
          tx
        );

        return true;
      });

      if (cancelled) expired++;
    } catch (error) {
      console.error(`Failed to expire sale ${sale.sale_transaction_id}:`, error);
    }
  }

  return expired;
};

// Cancel all unpaid transactions whose payment deadline has passed
export const expireOverduePayments = async (now = new Date()) => {
  const [rentals, sales] = await Promise.all([
    expireOverdueRentals(now),
    expireOverdueSales(now),
  ]);

  return { rentals, sales };
};
