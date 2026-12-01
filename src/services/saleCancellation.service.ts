import type { Prisma } from "@prisma/client";
import { resolvePaymentNotifications } from "./notification.service.js";

export const cancelActiveSales = async (
  tx: Prisma.TransactionClient,
  sales: { sale_transaction_id: string; product_id: string; quantity: number }[]
) => {
  const cancelled: string[] = [];

  for (const sale of sales) {
    const { count } = await tx.saleTransaction.updateMany({
      where: {
        sale_transaction_id: sale.sale_transaction_id,
        status: { notIn: ["completed", "cancelled"] },
      },
      data: { status: "cancelled" },
    });
    if (count === 0) continue;

    await tx.product.update({
      where: { product_id: sale.product_id },
      data: { stok_jual: { increment: sale.quantity } },
    });

    // Pengingat "segera bayar" tidak relevan lagi
    await resolvePaymentNotifications({ sale_transaction_id: sale.sale_transaction_id }, tx);
    cancelled.push(sale.sale_transaction_id);
  }

  return cancelled;
};
