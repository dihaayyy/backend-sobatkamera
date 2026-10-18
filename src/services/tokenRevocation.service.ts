import { createHash } from "node:crypto";
import { isRedisReady, redis } from "../config/redis.js";
import { TOKEN_LIFETIME_SECONDS } from "../config/jwt.js";
import { ServiceUnavailableError } from "../errors/AppError.js";

// Pencabutan token JWT lewat Redis:
// - Logout: hash token disimpan sampai token itu kedaluwarsa, lalu hilang sendiri.
// - Logout semua perangkat / role berubah: simpan "waktu batas" per user;
//   token yang dibuat (iat) sebelum waktu itu ditolak.
const revokedKey = (token: string) =>
  `auth:revoked:${createHash("sha256").update(token).digest("hex")}`;
const validAfterKey = (userId: string) => `auth:valid-after:${userId}`;

const nowSeconds = () => Math.floor(Date.now() / 1000);

// Menulis pencabutan wajib berhasil, kalau tidak logout hanya terjadi di sisi client
const requireRedis = () => {
  if (!redis || !isRedisReady()) {
    throw new ServiceUnavailableError(
      "Logout service is temporarily unavailable, please try again later"
    );
  }
  return redis;
};

// Cabut satu token (logout dari perangkat ini)
export const revokeToken = async (token: string, expiresAt: number) => {
  const ttl = expiresAt - nowSeconds();
  if (ttl <= 0) return; // sudah kedaluwarsa, tidak perlu disimpan
  await requireRedis().set(revokedKey(token), "1", "EX", ttl);
};

// Cabut semua token milik user. Panggil juga setiap kali role user diubah,
// supaya token lama yang masih membawa role lama tidak bisa dipakai lagi.
export const revokeAllUserTokens = async (userId: string) => {
  // Disimpan selama masa berlaku token: setelah itu semua token lama pasti sudah kedaluwarsa
  await requireRedis().set(
    validAfterKey(userId),
    String(nowSeconds()),
    "EX",
    TOKEN_LIFETIME_SECONDS
  );
};

// Fail-open: kalau Redis mati, token yang tanda tangannya valid tetap diterima
// (aplikasi tetap jalan; token yang sudah dicabut sementara masih bisa dipakai).
export const isTokenRevoked = async (
  token: string,
  payload: { userId: string; iat: number }
) => {
  if (!redis || !isRedisReady()) return false;

  try {
    const [revoked, validAfter] = await redis.mget(
      revokedKey(token),
      validAfterKey(payload.userId)
    );
    if (revoked) return true;
    return validAfter !== null && payload.iat < Number(validAfter);
  } catch (error) {
    console.error("[auth] Failed to check token revocation:", error.message);
    return false;
  }
};
