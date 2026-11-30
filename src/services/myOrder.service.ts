import prisma from "../config/prisma.js";
import { NotFoundError } from "../errors/AppError.js";
import { buyerOrderProductSelect } from "./product.service.js";
import { saleShipmentSelect } from "./selects.js";

export type OrderType = "sewa" | "beli";

const complaintSelect = {
  complaint_id: true,
  issue: true,
  description: true,
  status: true,
  response: true,
  created_at: true,
  updated_at: true,
} as const;

const orderInclude = {
  product: { select: buyerOrderProductSelect },
  complaints: {
    select: complaintSelect,
    orderBy: { created_at: "desc" as const },
  },
};

export const getMyOrderDetail = async (
  type: OrderType,
  id: string,
  userId: string,
) => {
  const order =
    type === "sewa"
      ? await prisma.rentalTransaction.findUnique({
          where: { rental_transaction_id: id },
          include: orderInclude,
        })
      : await prisma.saleTransaction.findUnique({
          where: { sale_transaction_id: id },
          include: {
            ...orderInclude,
            shipment: {
              select: {
                ...saleShipmentSelect,
                // Riwayat pelacakan paket
                events: {
                  select: { event_id: true, status: true, description: true, occurred_at: true },
                  orderBy: { occurred_at: "asc" as const },
                },
              },
            },
          },
        });

  if (!order || order.user_id !== userId) {
    throw new NotFoundError("Order not found");
  }

  const review = await prisma.review.findUnique({
    where: {
      user_id_product_id: { user_id: userId, product_id: order.product_id },
    },
    select: { review_id: true, rating: true, comment: true, created_at: true },
  });

  const transactionWhere =
    type === "sewa"
      ? { rental_transaction_id: id }
      : { sale_transaction_id: id };
  await prisma.complaint.updateMany({
    where: { ...transactionWhere, user_id: userId, has_unread_update: true },
    data: { has_unread_update: false },
  });

  const hasOpenComplaint = order.complaints.some(
    (complaint) => complaint.status !== "selesai",
  );

  return {
    ...order,
    type,
    review,
    can_review: order.status === "completed" && review === null,
    can_complain:
      (order.status === "confirmed" || order.status === "completed") &&
      !hasOpenComplaint,
  };
};
