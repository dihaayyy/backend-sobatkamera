import app from "./src/app.js";
import { closeRedis } from "./src/config/redis.js";
import { closeQueues } from "./src/queues/queues.js";
import { warnIfNoWorkers } from "./src/queues/producers.js";
import { startWorkers } from "./src/workers/index.js";

// Menjalankan API sebagai server biasa (lokal, VPS, Render/Railway).
const PORT = process.env.PORT || 3000;
let stopWorkers: (() => Promise<void>) | null = null;

const server = app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);

  // `npm run worker`.
  if (process.env.RUN_WORKERS === "true") {
    startWorkers()
      .then((stop) => {
        stopWorkers = stop;
      })
      .catch((error) => console.error("[worker] failed to start in API process:", error.message));
  } else {
    // Beri waktu Redis tersambung sebelum mengecek apakah worker sudah jalan
    setTimeout(() => void warnIfNoWorkers(), 5_000).unref();
  }
});

// Berhenti dengan rapi: tolak koneksi baru, selesaikan job yang berjalan, lalu tutup Redis
const shutdown = (signal: string) => {
  console.log(`${signal} received, shutting down...`);
  server.close(async () => {
    await stopWorkers?.();
    await closeQueues();
    await closeRedis();
    process.exit(0);
  });
  // Paksa keluar kalau ada koneksi yang tidak kunjung selesai
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
