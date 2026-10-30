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

// Rate limiter fixed-window di Redis: INCR per jendela waktu.
// Fail-open: kalau Redis mati atau error, request tetap dilayani tanpa batas.
export const rateLimit = ({
  name,
  windowSeconds,
  max,
  key,
  message = "Too many requests, please try again later",
}: RateLimitOptions) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    const identity = key(req);
    if (!identity || !redis || !isRedisReady()) return next();

    const window = Math.floor(Date.now() / 1000 / windowSeconds);
    const redisKey = `rl:${name}:${identity}:${window}`;

    try {
      const results = await redis
        .multi()
        .incr(redisKey)
        .expire(redisKey, windowSeconds)
        .exec();
      const count = Number(results?.[0]?.[1] ?? 0);

      const resetSeconds = (window + 1) * windowSeconds - Math.floor(Date.now() / 1000);
      res.setHeader("RateLimit-Limit", String(max));
      res.setHeader("RateLimit-Remaining", String(Math.max(0, max - count)));
      res.setHeader("RateLimit-Reset", String(resetSeconds));

      if (count > max) {
        res.setHeader("Retry-After", String(resetSeconds));
        return response.error(res, message, 429);
      }
    } catch (error) {
      console.error(`[rate-limit] ${name} skipped:`, (error as Error).message);
    }

    next();
  };
};

// ---- Batas yang dipakai di route ----

// Semua request API per IP. Cukup longgar untuk polling navbar (±6 request/menit per tab)
// dan beberapa pengguna di balik satu IP (kampus/kantor).
export const globalLimiter = rateLimit({
  name: "global",
  windowSeconds: 15 * 60,
  max: 1000,
  key: byIp,
});

// Login: per IP dan per email (melawan tebak password ke satu akun dari banyak IP)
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

// Kirim OTP memakan kuota email: per IP dan per email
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

// Verifikasi OTP per IP; batas 5 percobaan per kode ada di otp.service
export const verifyOtpLimiter = rateLimit({
  name: "otp-verify-ip",
  windowSeconds: 15 * 60,
  max: 20,
  key: byIp,
  message: "Too many verification attempts, please try again later",
});

// Anti-spam (setelah authenticateToken, dihitung per user)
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
// Geocoding diteruskan ke Nominatim yang punya batas pemakaian sendiri
export const geocodeLimiter = rateLimit({
  name: "geocode",
  windowSeconds: 60,
  max: 20,
  key: byUser,
  message: "Too many location lookups, please wait a moment",
});
