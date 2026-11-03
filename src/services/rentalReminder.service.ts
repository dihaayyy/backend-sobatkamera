import prisma from "../config/prisma.js";
import { createNotification } from "./notification.service.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// Kirim pengingat "batas pengembalian" (dipanggil job H-1).
// Mengembalikan alasan kalau pengingat tidak perlu dikirim.
export const sendRentalDeadlineReminder = async (rentalId: string) => {
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: rentalId },
    select: {
      rental_transaction_id: true,
      user_id: true,
      product_id: true,
      status: true,
      tanggal_selesai: true,
    },
  });

  if (!rental) return { sent: false, reason: "not_found" };
  // Hanya sewa yang sedang berjalan; pending/selesai/batal tidak perlu diingatkan
  if (rental.status !== "confirmed") return { sent: false, reason: rental.status };
  if (rental.tanggal_selesai.getTime() <= Date.now()) {
    return { sent: false, reason: "already_ended" };
  }

    const since = Math.min(Date.now() - 12 * HOUR_MS, rental.tanggal_selesai.getTime() - DAY_MS);
  const recentReminder = await prisma.notification.findFirst({
    where: {
      rental_transaction_id: rentalId,
      type: "rental_deadline",
      created_at: { gte: new Date(since) },
    },
    select: { notification_id: true },
  });
  if (recentReminder) return { sent: false, reason: "recently_reminded" };

  await createNotification({
    user_id: rental.user_id,
    product_id: rental.product_id,
    type: "rental_deadline",
    transaction_type: "sewa",
    deadline: rental.tanggal_selesai,
    rental_transaction_id: rentalId,
  });

  return { sent: true };
};

export const sendDueRentalReminders = async (now = new Date()) => {
  const due = await prisma.rentalTransaction.findMany({
    where: {
      status: "confirmed",
      tanggal_selesai: { gt: now, lte: new Date(now.getTime() + DAY_MS) },
    },
    select: { rental_transaction_id: true },
  });

  let sent = 0;
  for (const rental of due) {
    const result = await sendRentalDeadlineReminder(rental.rental_transaction_id);
    if (result.sent) sent++;
  }
  return { checked: due.length, sent };
};
