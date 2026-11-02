import type { NextFunction, Request, Response } from "express";
import { isRedisReady, redis } from "../config/redis.js";
import { response } from "../utils/response.js";

type RateLimitOptions = {
  // Nama unik, dipakai sebagai bagian key Redis
  name: string;
  windowSeconds: number;
  max: number;
  // Identitas yang dihitung; kembalikan null untuk melewati limiter
  key: (req: Request) => string | null | undefined;
  message?: string;
};

// Identitas umum: IP (req.ip sudah memperhitungkan trust proxy)
export const byIp = (req: Request) => req.ip;
// Untuk route yang sudah melewati authenticateToken
export const byUser = (req: Request) => req.user?.userId;
// Untuk login/OTP: batasi per email meski penyerang berganti-ganti IP
export const byEmail = (req: Request) =>
  typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : null;

const MAX_MEMORY_KEYS = 50_000;
const CLEANUP_INTERVAL_MS = 60_000;

const memoryCounts = new Map<string, { count: number; expiresAt: number }>();

const removeExpiredMemoryKeys = () => {
  const now = Date.now();
  for (const [memoryKey, entry] of memoryCounts) {
    if (entry.expiresAt <= now) memoryCounts.delete(memoryKey);
  }
};

setInterval(removeExpiredMemoryKeys, CLEANUP_INTERVAL_MS).unref();

const incrementInMemory = (memoryKey: string, expiresAt: number) => {
  const entry = memoryCounts.get(memoryKey);
  if (entry && entry.expiresAt > Date.now()) {
    entry.count += 1;
    return entry.count;
  }

  if (!entry && memoryCounts.size >= MAX_MEMORY_KEYS) {
    removeExpiredMemoryKeys();
    if (memoryCounts.size >= MAX_MEMORY_KEYS) {
      const oldestKey = memoryCounts.keys().next().value;
      if (oldestKey !== undefined) memoryCounts.delete(oldestKey);
    }
  }

  memoryCounts.set(memoryKey, { count: 1, expiresAt });
  return 1;
};

const incrementInRedis = async (redisKey: string, windowSeconds: number) => {
  const results = await redis!
    .multi()
    .incr(redisKey)
    .expire(redisKey, windowSeconds)
    .exec();
  return Number(results?.[0]?.[1] ?? 0);
};

export const rateLimit = ({
  name,
  windowSeconds,
  max,
  key,
  message = "Too many requests, please try again later",
}: RateLimitOptions) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    const identity = key(req);
    if (!identity) return next();

    const window = Math.floor(Date.now() / 1000 / windowSeconds);
    const counterKey = `rl:${name}:${identity}:${window}`;
    const windowEndsAt = (window + 1) * windowSeconds * 1000;

    let count: number;
    if (redis && isRedisReady()) {
      try {
        count = await incrementInRedis(counterKey, windowSeconds);
      } catch (error) {
        console.error(`[rate-limit] ${name} using memory:`, (error as Error).message);
        count = incrementInMemory(counterKey, windowEndsAt);
      }
    } else {
      count = incrementInMemory(counterKey, windowEndsAt);
    }

    const resetSeconds = Math.ceil((windowEndsAt - Date.now()) / 1000);
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, max - count)));
    res.setHeader("RateLimit-Reset", String(resetSeconds));

    if (count > max) {
      res.setHeader("Retry-After", String(resetSeconds));
      return response.error(res, message, 429);
    }

    next();
  };
};

export const globalLimiter = rateLimit({
  name: "global",
  windowSeconds: 15 * 60,
  max: 1000,
  key: byIp,
});

export const loginIpLimiter = rateLimit({
  name: "login-ip",
  windowSeconds: 15 * 60,
  max: 20,
  key: byIp,
  message: "Too many login attempts, please try again later",
});
export const loginEmailLimiter = rateLimit({
  name: "login-email",
  windowSeconds: 15 * 60,
  max: 10,
  key: byEmail,
  message: "Too many login attempts for this account, please try again later",
});

export const registerLimiter = rateLimit({
  name: "register",
  windowSeconds: 60 * 60,
  max: 5,
  key: byIp,
  message: "Too many registrations from this IP, please try again later",
});

export const requestOtpIpLimiter = rateLimit({
  name: "otp-request-ip",
  windowSeconds: 60 * 60,
  max: 10,
  key: byIp,
  message: "Too many OTP requests, please try again later",
});
export const requestOtpEmailLimiter = rateLimit({
  name: "otp-request-email",
  windowSeconds: 60 * 60,
  max: 5,
  key: byEmail,
  message: "Too many OTP requests for this email, please try again later",
});

export const verifyOtpLimiter = rateLimit({
  name: "otp-verify-ip",
  windowSeconds: 15 * 60,
  max: 20,
  key: byIp,
  message: "Too many verification attempts, please try again later",
});

export const changePasswordLimiter = rateLimit({
  name: "change-password",
  windowSeconds: 15 * 60,
  max: 10,
  key: byUser,
  message: "Too many password change attempts, please try again later",
});

export const chatMessageLimiter = rateLimit({
  name: "chat-message",
  windowSeconds: 60,
  max: 30,
  key: byUser,
  message: "You are sending messages too quickly, please slow down",
});
export const startConversationLimiter = rateLimit({
  name: "chat-start",
  windowSeconds: 60 * 60,
  max: 20,
  key: byUser,
  message: "Too many new conversations, please try again later",
});
export const reviewLimiter = rateLimit({
  name: "review-create",
  windowSeconds: 60 * 60,
  max: 10,
  key: byUser,
  message: "Too many reviews, please try again later",
});
export const complaintLimiter = rateLimit({
  name: "complaint-create",
  windowSeconds: 60 * 60,
  max: 5,
  key: byUser,
  message: "Too many complaints, please try again later",
});

export const uploadLimiter = rateLimit({
  name: "image-upload",
  windowSeconds: 60 * 60,
  max: 30,
  key: byUser,
  message: "Too many image uploads, please try again later",
});

export const geocodeLimiter = rateLimit({
  name: "geocode",
  windowSeconds: 60,
  max: 20,
  key: byUser,
  message: "Too many location lookups, please wait a moment",
});
