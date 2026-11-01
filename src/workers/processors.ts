import type { Job } from "bullmq";
import {
  sendNotificationEmail,
  sendOTPEmail,
  sendPasswordResetEmail,
} from "../config/mailer.js";
import type {
  EmailJob,
  PaymentExpiryJob,
  RentalReminderJob,
} from "../queues/queues.js";
import { buildNotificationEmail } from "../services/notificationEmail.service.js";
import {
  expireOverduePayments,
  expireRentalById,
  expireSaleById,
} from "../services/paymentExpiry.service.js";
import { sendRentalDeadlineReminder } from "../services/rentalReminder.service.js";

// ---- queue "email" ----
export const processEmail = async (job: Job) => {
  const { name, data } = job as unknown as EmailJob;

  if (name === "otp") {
    if (data.purpose === "reset") {
      await sendPasswordResetEmail(data.email, data.otp);
    } else {
      await sendOTPEmail(data.email, "", data.otp);
    }
    return { sent: true };
  }

  const email = await buildNotificationEmail(data.notificationId);
  if (!email) {
    // Bisa jadi transaksi database pembuatnya belum ter-commit: lempar agar dicoba ulang.
    // Kalau transaksinya dibatalkan, job berhenti setelah batas percobaan.
    throw new Error(`Notification ${data.notificationId} not found (yet)`);
  }
  await sendNotificationEmail(email.to, email.content);
  return { sent: true };
};

// ---- queue "payment-expiry" ----
export const processPaymentExpiry = async (job: Job) => {
  const { name, data } = job as unknown as PaymentExpiryJob;

  if (name === "sweep") {
    const result = await expireOverduePayments();
    if (result.rentals || result.sales) {
      console.log(
        `[payment-expiry] Sweep cancelled ${result.rentals} rental(s) and ${result.sales} sale(s)`
      );
    }
    return result;
  }

  // false = sudah dibayar/dibatalkan, tidak ada yang perlu dilakukan
  const expired =
    data.kind === "rental" ? await expireRentalById(data.id) : await expireSaleById(data.id);
  if (expired) console.log(`[payment-expiry] Cancelled ${data.kind} ${data.id}`);
  return { expired };
};

// ---- queue "rental-reminder" ----
export const processRentalReminder = async (job: Job) => {
  const { data } = job as unknown as RentalReminderJob;
  return sendRentalDeadlineReminder(data.rentalId);
};
