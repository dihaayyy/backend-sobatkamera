import type { ConnectionOptions } from "bullmq";
import { redisUrl } from "../config/redis.js";

// BullMQ butuh koneksi sendiri (bukan client di config/redis.ts) karena opsinya berbeda.
export const isQueueEnabled = Boolean(redisUrl);

export const isInlineQueue = process.env.QUEUE_MODE === "inline";

// Untuk server API yang menambah job: langsung gagal saat Redis mati,
// supaya request tidak menggantung menunggu koneksi pulih.
export const producerConnection = (): ConnectionOptions => ({
  url: redisUrl,
  enableOfflineQueue: false,
});

// Untuk worker: wajib maxRetriesPerRequest=null (syarat BullMQ untuk koneksi blocking),
// dan biarkan menunggu sampai Redis kembali.
export const workerConnection = (): ConnectionOptions => ({
  url: redisUrl,
  maxRetriesPerRequest: null,
});
