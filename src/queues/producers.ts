import type { JobsOptions } from "bullmq";
import { isRedisReady } from "../config/redis.js";
import { sendOTPEmail, sendPasswordResetEmail } from "../config/mailer.js";
import { ServiceUnavailableError } from "../errors/AppError.js";
import { queueNotificationEmail } from "../services/emailOutbox.service.js";
import { isInlineQueue } from "./connection.js";
import { getQueue, QUEUE_NAMES, type TransactionKind } from "./queues.js";
import type { OtpPurpose } from "../services/otp.service.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_SECONDS = 7 * 24 * 60 * 60;

// Job yang tidak wajib berhasil saat ditambahkan (ada pengamannya): kalau Redis mati
// atau gagal, cukup dicatat di log tanpa menggagalkan request.
const bestEffort = async (label: string, run: () => Promise<unknown>) => {
  if (isInlineQueue) return;
  if (!isRedisReady()) {
    console.warn(`[queue] ${label} skipped: Redis is not available`);
    return;
  }
  try {
    await run();
  } catch (error) {
    console.error(`[queue] ${label} failed:`, (error as Error).message);
  }
};

// jobId tidak boleh mengandung ":" (aturan BullMQ)
const paymentJobId = (kind: TransactionKind, id: string) => `${kind}-${id}`;
const reminderJobId = (rentalId: string) => `reminder-${rentalId}`;

const delayUntil = (date: Date) => Math.max(0, date.getTime() - Date.now());

// ---- Email ----

export const enqueueOtpEmail = async (
  email: string,
  otp: string,
  purpose: OtpPurpose = "verify"
) => {
  if (isInlineQueue) {
    try {
      if (purpose === "reset") await sendPasswordResetEmail(email, otp);
      else await sendOTPEmail(email, "", otp);
    } catch (error) {
      console.error("[otp] email failed:", (error as Error).message);
      throw new ServiceUnavailableError(
        "Email service is temporarily unavailable, please try again later"
      );
    }
    return;
  }

  const queue = getQueue(QUEUE_NAMES.email);
  if (!queue || !isRedisReady()) {
    throw new ServiceUnavailableError(
      "Email service is temporarily unavailable, please try again later"
    );
  }
  await queue.add(
    "otp",
    { email, otp, purpose },
    {
      attempts: 3,
      backoff: { type: "exponential", delay: 5_000 },
      removeOnComplete: true,
      removeOnFail: true,
    } satisfies JobsOptions
  );
};

// Email untuk notifikasi in-app. Diberi jeda sedikit karena notifikasi biasanya dibuat
// di dalam transaksi database yang belum di-commit saat job ditambahkan.
export const enqueueNotificationEmail = (notificationId: string) => {
  if (isInlineQueue) return queueNotificationEmail(notificationId);

  return bestEffort(`notification email ${notificationId}`, () =>
    getQueue(QUEUE_NAMES.email)!.add(
      "notification",
      { notificationId },
      {
        delay: 3_000,
        attempts: 5,
        backoff: { type: "exponential", delay: 10_000 },
        removeOnComplete: { age: 24 * 60 * 60, count: 1000 },
        removeOnFail: { age: WEEK_SECONDS },
      }
    )
  );
};

// ---- Tenggat pembayaran ----

// Satu job tertunda per transaksi, berjalan tepat saat tenggat lewat.
// Kalau gagal ditambahkan, sweep berkala di worker tetap akan membatalkannya.
export const schedulePaymentExpiry = (
  kind: TransactionKind,
  id: string,
  deadline: Date | null
) => {
  if (!deadline) return Promise.resolve(); // bayar di tempat: tanpa tenggat
  return bestEffort(`payment expiry ${kind} ${id}`, () =>
    getQueue(QUEUE_NAMES.paymentExpiry)!.add(
      "expire",
      { kind, id },
      {
        jobId: paymentJobId(kind, id),
        delay: delayUntil(deadline),
        attempts: 5,
        backoff: { type: "exponential", delay: 30_000 },
        removeOnComplete: true,
        removeOnFail: { age: WEEK_SECONDS },
      }
    )
  );
};

// Sudah dibayar: job tidak diperlukan lagi (worker juga akan mengabaikannya)
export const cancelPaymentExpiry = (kind: TransactionKind, id: string) =>
  bestEffort(`cancel payment expiry ${kind} ${id}`, () =>
    getQueue(QUEUE_NAMES.paymentExpiry)!.remove(paymentJobId(kind, id))
  );

// ---- Pengingat tenggat sewa (H-1) ----

// Dipanggil saat sewa dibuat dan saat dikonfirmasi. jobId yang sama mencegah job ganda
// selama job sebelumnya masih menunggu; job yang selesai langsung dihapus sehingga
// bisa dijadwalkan ulang ketika sewa dikonfirmasi belakangan.
export const scheduleRentalReminder = (rentalId: string, tanggalSelesai: Date) => {
  if (tanggalSelesai.getTime() <= Date.now()) return Promise.resolve();
  const remindAt = new Date(tanggalSelesai.getTime() - DAY_MS);
  return bestEffort(`rental reminder ${rentalId}`, () =>
    getQueue(QUEUE_NAMES.rentalReminder)!.add(
      "remind",
      { rentalId },
      {
        jobId: reminderJobId(rentalId),
        delay: delayUntil(remindAt),
        attempts: 5,
        backoff: { type: "exponential", delay: 30_000 },
        removeOnComplete: true,
        removeOnFail: { age: WEEK_SECONDS },
      }
    )
  );
};

// Tanggal selesai berubah: ganti job lama dengan jadwal baru
export const rescheduleRentalReminder = async (
  rentalId: string,
  tanggalSelesai: Date
) => {
  await bestEffort(`remove rental reminder ${rentalId}`, () =>
    getQueue(QUEUE_NAMES.rentalReminder)!.remove(reminderJobId(rentalId))
  );
  await scheduleRentalReminder(rentalId, tanggalSelesai);
};

export const enqueueShipmentEvent = async (eventId: string) => {
  if (isInlineQueue || !isRedisReady()) return false;
  const queue = getQueue(QUEUE_NAMES.shippingUpdate);
  if (!queue) return false;
  try {
    await queue.add(
      "apply",
      { eventId },
      {
        jobId: `shipevt-${eventId.replace(/:/g, "_")}`,
        attempts: 8,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: { age: 24 * 60 * 60, count: 1000 },
        removeOnFail: { age: WEEK_SECONDS },
      } satisfies JobsOptions
    );
    return true;
  } catch (error) {
    console.error(`[queue] shipment event ${eventId} failed:`, (error as Error).message);
    return false;
  }
};

// ---- Diagnostik ----

// Peringatan di log server kalau belum ada worker yang mengambil job
export const warnIfNoWorkers = async () => {
  if (isInlineQueue) return;
  const queue = getQueue(QUEUE_NAMES.email);
  if (!queue || !isRedisReady()) return;
  try {
    if ((await queue.getWorkersCount()) === 0) {
      console.warn(
        "[queue] Belum ada worker aktif: email, pembatalan otomatis, dan pengingat tidak diproses. Jalankan `npm run worker`."
      );
    }
  } catch {
    // diagnostik saja, abaikan kalau gagal
  }
};
