import { Redis } from "ioredis";
import { isProduction } from "./security.js";

// Lokal: Memurai/Redis di localhost. Production: isi REDIS_URL (mis. rediss://... dari Upstash).
const DEFAULT_DEV_URL = "redis://localhost:6379";
// Dipakai juga oleh BullMQ (src/queues/connection.ts) dengan koneksi terpisah
export const redisUrl = process.env.REDIS_URL || (isProduction ? undefined : DEFAULT_DEV_URL);

// Perilaku saat Redis mati:
// - Perintah langsung gagal (tidak antre & tidak menggantung request), karena
//   enableOfflineQueue=false dan maxRetriesPerRequest=1.
// - Pemakai menentukan sendiri: rate limiting boleh tetap jalan tanpa batas (fail-open),
//   OTP harus ditolak sementara (fail-closed).
// - ioredis terus mencoba menyambung ulang di belakang layar.
const createClient = (url: string) => {
  const client = new Redis(url, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 5_000,
    retryStrategy: (attempt) => Math.min(attempt * 500, 10_000),
  });

  // Log hanya saat status berubah, bukan setiap percobaan ulang
  let wasReady = false;
  client.on("ready", () => {
    wasReady = true;
    console.log("[redis] is successfully Connected!");
  });
  client.on("error", (error) => {
    if (wasReady) {
      wasReady = false;
      console.error("[redis] Connection lost:", error.message);
    }
  });

  return client;
};

if (!redisUrl) {
  console.warn("[redis] REDIS_URL belum diatur: fitur yang memakai Redis tidak aktif");
}

export const redis = redisUrl ? createClient(redisUrl) : null;

export const isRedisReady = () => redis?.status === "ready";

export const getRedisStatus = () => redis?.status ?? "disabled";

// Tutup koneksi saat server berhenti
export const closeRedis = async () => {
  if (redis && redis.status !== "end") {
    await redis.quit().catch(() => redis.disconnect());
  }
};
