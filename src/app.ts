import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import router from "./routes/index.routes.js";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler.js";
import { BODY_LIMIT, corsOptions, getTrustProxy } from "./config/security.js";
import { getRedisStatus, waitForRedisReady } from "./config/redis.js";
import { globalLimiter } from "./middlewares/rateLimit.js";

const app = express();

app.set("trust proxy", getTrustProxy());
app.disable("x-powered-by");

app.use(helmet());
app.use(cors(corsOptions));

app.use(morgan("dev"));
app.use(
  express.json({
    limit: BODY_LIMIT,
    verify: (req, _res, buf) => {
      (req as express.Request).rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: BODY_LIMIT }));

if (process.env.VERCEL) {
  app.use(async (_req, _res, next) => {
    await waitForRedisReady();
    next();
  });
}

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

export default app;
