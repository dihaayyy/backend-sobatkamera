import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import router from "./src/routes/index.routes.js";
import {
  errorHandler,
  notFoundHandler,
} from "./src/middlewares/errorHandler.js";
import { startPaymentExpiryJob } from "./src/jobs/paymentExpiry.job.js";
import {
  BODY_LIMIT,
  corsOptions,
  getTrustProxy,
} from "./src/config/security.js";
import { closeRedis, getRedisStatus } from "./src/config/redis.js";
import { globalLimiter } from "./src/middlewares/rateLimit.js";

const app = express();

app.set("trust proxy", getTrustProxy());
app.disable("x-powered-by");

app.use(helmet());
app.use(cors(corsOptions));

app.use(morgan("dev"));
app.use(express.json({ limit: BODY_LIMIT }));
app.use(express.urlencoded({ extended: true, limit: BODY_LIMIT }));

app.get("/", (req, res) => {
  const currentTime = new Date().toLocaleString();
  const serverUptime = process.uptime().toFixed(2) + " seconds";

  res.json({
    message: "Welcome to SobatKamera API",
    version: "1.0.0",
    serverTime: currentTime,
    serverUptime: serverUptime,
    environment: process.env.NODE_ENV || "development",
    redis: getRedisStatus(),
    endpoints: {
      base: "/api/v1",
      users: "/api/v1/users",
    },
    status: "operational",
  });
});

// routes
app.use("/api/v1", globalLimiter, router);

// Handle errors
app.use(errorHandler);
app.use(notFoundHandler);

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  startPaymentExpiryJob();
});

// Berhenti dengan rapi: tolak koneksi baru, lalu tutup koneksi Redis
const shutdown = (signal: string) => {
  console.log(`${signal} received, shutting down...`);
  server.close(async () => {
    await closeRedis();
    process.exit(0);
  });
  // Paksa keluar kalau ada koneksi yang tidak kunjung selesai
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
