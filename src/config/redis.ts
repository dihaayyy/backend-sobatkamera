import { Redis } from "ioredis";
import { isProduction } from "./security.js";

// Lokal: Memurai/Redis di localhost. Production: isi REDIS_URL (mis. rediss://... dari Upstash).
const DEFAULT_DEV_URL = "redis://localhost:6379";
export const redisUrl = process.env.REDIS_URL || (isProduction ? undefined : DEFAULT_DEV_URL);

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

export const waitForRedisReady = async (timeoutMs = 3_000) => {
  const client = redis;
  if (!client || client.status === "ready" || client.status === "end") return;

  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      client.off("ready", done);
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    client.once("ready", done);
  });
};

export const getRedisStatus = () => redis?.status ?? "disabled";

// Tutup koneksi saat server berhenti
export const closeRedis = async () => {
  if (redis && redis.status !== "end") {
    await redis.quit().catch(() => redis.disconnect());
  }
};
