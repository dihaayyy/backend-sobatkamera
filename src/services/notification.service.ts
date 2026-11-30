import type {
  FulfillmentStatus,
  NotificationType,
  Prisma,
  ShippingStatus,
  TransactionType,
} from "@prisma/client";
import prisma from "../config/prisma.js";
import { getPagination, pageMeta } from "../utils/pagination.js";
import { NotFoundError } from "../errors/AppError.js";
import { enqueueNotificationEmail } from "../queues/producers.js";
import { isInlineQueue } from "../queues/connection.js";

export interface NotificationFilters {
  page?: number | string;
  limit?: number | string;
  type?: string;
  category?: string;
  is_read?: string;
}

export interface CreateNotificationInput {
  user_id: string;
  product_id: string;
  type: NotificationType;
  transaction_type: TransactionType | null; // null untuk notifikasi produk
  order_status?: FulfillmentStatus;
  deadline?: Date | null;
  amount?: Prisma.Decimal | number | null;
  rating?: number;
  note?: string;
  shipping_status?: ShippingStatus;
  rental_transaction_id?: string;
  sale_transaction_id?: string;
}

const DEADLINE_TYPES: NotificationType[] = ["rental_deadline", "payment_deadline"];

// Create a notification (dipanggil dari service lain, bisa di dalam $transaction)
// lalu email-nya di queue. Antrean tidak ditunggu agar transaksi database tetap singkat;
// worker mencoba ulang kalau transaksinya belum ter-commit saat job diambil.
export const createNotification = async (
  data: CreateNotificationInput,
  tx: Prisma.TransactionClient = prisma
) => {
  const notification = await tx.notification.create({ data });
  const queued = enqueueNotificationEmail(notification.notification_id);
  if (isInlineQueue) await queued;
  return notification;
};

// Beri tahu semua admin bahwa ada produk yang menunggu verifikasi.
export const notifyAdminsProductPendingReview = async (
  product: { product_id: string; owner_id: string },
  resubmitted: boolean,
  tx: Prisma.TransactionClient = prisma
) => {
  const admins = await tx.user.findMany({
    where: { role: "ADMIN", user_id: { not: product.owner_id } },
    select: { user_id: true },
  });

  for (const admin of admins) {
    await createNotification(
      {
        user_id: admin.user_id,
        product_id: product.product_id,
        type: "product_pending_review",
        transaction_type: null,
        note: resubmitted ? "Diajukan ulang setelah diperbarui" : undefined,
      },
      tx
    );
  }
};

// Mark payment deadline notifications of a transaction as read (setelah dibayar)
export const resolvePaymentNotifications = (
  where: { rental_transaction_id: string } | { sale_transaction_id: string },
  tx: Prisma.TransactionClient = prisma
) => {
  return tx.notification.updateMany({
    where: { ...where, type: "payment_deadline", is_read: false },
    data: { is_read: true },
  });
};

// Get notifications for the logged in user
export const getUserNotifications = async (
  userId: string,
  filters: NotificationFilters = {}
) => {
  const { page = 1, limit = 20, type, category, is_read } = filters;
  const { currentPage, take, skip } = getPagination(page, limit);
  const where: Prisma.NotificationWhereInput = { user_id: userId };

  if (type) {
    where.type = type as NotificationType;
  } else if (category === "tenggat") {
    where.type = { in: DEADLINE_TYPES };
  } else if (category === "transaksi") {
    where.type = { notIn: DEADLINE_TYPES };
  }

  if (is_read !== undefined) {
    where.is_read = is_read === "true";
  }

  const [notifications, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      include: {
        product: {
          select: {
            product_id: true,
            nama_kamera: true,
            gambar: true,
          },
        },
      },
      orderBy: { created_at: "desc" },
      skip,
      take,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { user_id: userId, is_read: false } }),
  ]);

  return {
    notifications,
    unread_count: unreadCount,
    meta: pageMeta(total, currentPage, take),
  };
};

// Get unread notification count (untuk badge navbar)
export const getUnreadNotificationCount = async (userId: string) => {
  const [total, deadline] = await Promise.all([
    prisma.notification.count({ where: { user_id: userId, is_read: false } }),
    prisma.notification.count({
      where: { user_id: userId, is_read: false, type: { in: DEADLINE_TYPES } },
    }),
  ]);

  return { unread_count: total, unread_deadline_count: deadline };
};

// Mark a notification as read
export const markNotificationAsRead = async (id: string, userId: string) => {
  const notification = await prisma.notification.findUnique({
    where: { notification_id: id },
  });

  if (!notification || notification.user_id !== userId) {
    throw new NotFoundError("Notification not found");
  }

  return prisma.notification.update({
    where: { notification_id: id },
    data: { is_read: true },
  });
};

// Mark all notifications as read
export const markAllNotificationsAsRead = async (userId: string) => {
  const result = await prisma.notification.updateMany({
    where: { user_id: userId, is_read: false },
    data: { is_read: true },
  });

  return { updated: result.count };
};

// Delete a notification
export const deleteNotification = async (id: string, userId: string) => {
  const result = await prisma.notification.deleteMany({
    where: { notification_id: id, user_id: userId },
  });

  if (result.count === 0) {
    throw new NotFoundError("Notification not found");
  }
};
