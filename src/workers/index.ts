import { Worker, type Processor } from "bullmq";
import { isQueueEnabled, workerConnection } from "../queues/connection.js";
import { closeQueues, getQueue, QUEUE_NAMES } from "../queues/queues.js";
import { PAYMENT_EXPIRY_CHECK_MINUTES } from "../utils/payment.js";
import {
  processEmail,
  processPaymentExpiry,
  processRentalReminder,
} from "./processors.js";

const createWorker = (name: string, processor: Processor, concurrency: number) => {
  const worker = new Worker(name, processor, {
    connection: workerConnection(),
    concurrency,
  });

  worker.on("failed", (job, error) => {
    const attempts = job ? `${job.attemptsMade}/${job.opts.attempts ?? 1}` : "?";
    console.error(`[worker:${name}] ${job?.name ?? "job"} ${job?.id ?? ""} failed (${attempts}):`, error.message);
  });
  // Error koneksi Redis: BullMQ akan menyambung ulang sendiri
  worker.on("error", (error) => {
    console.error(`[worker:${name}] ${error.message}`);
  });

  return worker;
};

export const startWorkers = async () => {
  if (!isQueueEnabled) {
    throw new Error("REDIS_URL belum diatur: worker tidak bisa berjalan");
  }

  const workers = [
    createWorker(QUEUE_NAMES.email, processEmail, 5),
    createWorker(QUEUE_NAMES.paymentExpiry, processPaymentExpiry, 5),
    createWorker(QUEUE_NAMES.rentalReminder, processRentalReminder, 5),
  ];

  // Pengaman: sweep berkala untuk transaksi yang job tertundanya terlewat
  // (mis. Redis sempat mati saat transaksi dibuat). Aman dipanggil berulang:
  // scheduler dengan id yang sama hanya diperbarui, tidak digandakan.
  await getQueue(QUEUE_NAMES.paymentExpiry)!.upsertJobScheduler(
    "payment-expiry-sweep",
    { every: PAYMENT_EXPIRY_CHECK_MINUTES * 60 * 1000 },
    {
      name: "sweep",
      data: {},
      opts: { removeOnComplete: true, removeOnFail: { age: 24 * 60 * 60 } },
    }
  );

  console.log(
    `[worker] Listening on queues: ${Object.values(QUEUE_NAMES).join(", ")} (sweep every ${PAYMENT_EXPIRY_CHECK_MINUTES} min)`
  );

  // Tutup dengan rapi: job yang sedang berjalan diselesaikan dulu
  return async () => {
    await Promise.allSettled(workers.map((worker) => worker.close()));
    await closeQueues();
  };
};
