import { drainEmailOutbox } from "./emailOutbox.service.js";
import { expireOverduePayments } from "./paymentExpiry.service.js";
import { sendDueRentalReminders } from "./rentalReminder.service.js";

const runTask = async <T>(name: string, task: () => Promise<T>) => {
  try {
    return await task();
  } catch (error) {
    console.error(`[cron] ${name} failed:`, (error as Error).message);
    return { error: (error as Error).message };
  }
};

export const runScheduledTasks = async () => ({
  // Batalkan pesanan yang lewat tenggat bayar (cek ke Xendit dulu untuk pesanan online)
  paymentExpiry: await runTask("payment-expiry", () => expireOverduePayments()),
  // Pengingat H-1 pengembalian sewa
  rentalReminders: await runTask("rental-reminders", () => sendDueRentalReminders()),
  // Kirim email notifikasi yang menunggu di kotak keluar
  emailOutbox: await runTask("email-outbox", () => drainEmailOutbox()),
});
