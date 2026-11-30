import { Queue } from "bullmq";
import { isQueueEnabled, producerConnection } from "./connection.js";
import type { OtpPurpose } from "../services/otp.service.js";

export const QUEUE_NAMES = {
  email: "email",
  paymentExpiry: "payment-expiry",
  rentalReminder: "rental-reminder",
  shippingUpdate: "shipping-update",
} as const;

// ---- Bentuk data setiap job ----

export type EmailJob =
  | { name: "otp"; data: { email: string; otp: string; purpose?: OtpPurpose } }
  | { name: "notification"; data: { notificationId: string } };

export type TransactionKind = "rental" | "sale";

export type PaymentExpiryJob =
  | { name: "expire"; data: { kind: TransactionKind; id: string } }
  | { name: "sweep"; data: Record<string, never> };

export type RentalReminderJob = { name: "remind"; data: { rentalId: string } };

// Event webhook pengiriman yang sudah dicatat di tabel ShipmentEvent
export type ShippingUpdateJob = { name: "apply"; data: { eventId: string } };

// Queue dibuat saat pertama dipakai, supaya proses yang tidak menambah job
// (atau saat Redis tidak dikonfigurasi) tidak membuka koneksi.
const queues = new Map<string, Queue>();

export const getQueue = (name: string) => {
  if (!isQueueEnabled) return null;
  let queue = queues.get(name);
  if (!queue) {
    queue = new Queue(name, { connection: producerConnection() });
    // Error koneksi sudah dicatat oleh config/redis.ts; cegah "unhandled error event"
    queue.on("error", () => {});
    queues.set(name, queue);
  }
  return queue;
};

export const closeQueues = async () => {
  await Promise.allSettled([...queues.values()].map((queue) => queue.close()));
  queues.clear();
};
