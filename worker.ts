// Proses terpisah untuk menjalankan job antrean (BullMQ): `npm run worker`
import "dotenv/config";
import { closeRedis } from "./src/config/redis.js";
import { startWorkers } from "./src/workers/index.js";

const stopWorkers = await startWorkers();

const shutdown = async (signal: string) => {
  console.log(`${signal} received, stopping worker...`);
  // Paksa keluar kalau ada job yang tidak kunjung selesai
  setTimeout(() => process.exit(1), 30_000).unref();
  await stopWorkers();
  await closeRedis();
  process.exit(0);
};
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
