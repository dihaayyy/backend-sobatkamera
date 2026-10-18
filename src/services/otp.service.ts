import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { isRedisReady, redis } from "../config/redis.js";
import { enqueueOtpEmail } from "../queues/producers.js";
import {
  ServiceUnavailableError,
  TooManyRequestsError,
} from "../errors/AppError.js";

// OTP disimpan di Redis (bukan database) supaya otomatis kedaluwarsa
// dan jumlah percobaannya bisa dihitung secara atomik.
export const OTP_TTL_SECONDS = 10 * 60; // sama dengan teks di email
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

const normalizeEmail = (email: string) => email.trim().toLowerCase();
const codeKey = (email: string) => `otp:code:${normalizeEmail(email)}`;
const cooldownKey = (email: string) => `otp:cooldown:${normalizeEmail(email)}`;

// Simpan hash, bukan kode aslinya; email ikut di-hash agar hash tiap akun berbeda
const hashOtp = (email: string, otp: string) =>
  createHash("sha256").update(`${normalizeEmail(email)}:${otp}`).digest("hex");

// Kode 6 digit dari generator acak kriptografis (bukan Math.random)
const generateOTP = () => randomInt(0, 1_000_000).toString().padStart(6, "0");

// Fail-closed: tanpa Redis, OTP tidak bisa disimpan/dicek dengan aman
const requireRedis = () => {
  if (!redis || !isRedisReady()) {
    throw new ServiceUnavailableError(
      "OTP service is temporarily unavailable, please try again later"
    );
  }
  return redis;
};

// Buat OTP baru (menggantikan OTP lama) lalu kirim ke email
export const createOtp = async (email: string) => {
  const client = requireRedis();

  // Jeda kirim ulang: SET NX hanya berhasil kalau belum ada jeda yang berjalan
  const cooldownSet = await client.set(
    cooldownKey(email),
    "1",
    "EX",
    OTP_RESEND_COOLDOWN_SECONDS,
    "NX"
  );
  if (cooldownSet !== "OK") {
    const wait = Math.max(1, await client.ttl(cooldownKey(email)));
    throw new TooManyRequestsError(
      `Please wait ${wait} seconds before requesting a new OTP`,
      wait
    );
  }

  const otp = generateOTP();
  await client
    .multi()
    .del(codeKey(email))
    .hset(codeKey(email), { hash: hashOtp(email, otp), attempts: 0 })
    .expire(codeKey(email), OTP_TTL_SECONDS)
    .exec();

  try {
    // Dikirim oleh worker dengan percobaan ulang otomatis
    await enqueueOtpEmail(email, otp);
  } catch (error) {
    // Gagal masuk antrean: buang kode & jeda supaya pengguna bisa langsung coba lagi
    await client.del(codeKey(email), cooldownKey(email));
    throw error;
  }

  return true;
};

// Cek OTP. Mengembalikan false kalau salah/kedaluwarsa; kode dihapus setelah berhasil
// atau setelah OTP_MAX_ATTEMPTS percobaan gagal.
export const verifyOtp = async (email: string, otp: string) => {
  const client = requireRedis();
  const key = codeKey(email);

  const storedHash = await client.hget(key, "hash");
  if (!storedHash) return false;

  // Hitung percobaan dulu (atomik) sebelum membandingkan, agar tebakan paralel tetap terhitung.
  // Lebih dari batas hanya bisa terjadi kalau ada tebakan paralel saat kode sedang dihapus.
  const attempts = await client.hincrby(key, "attempts", 1);
  if (attempts > OTP_MAX_ATTEMPTS) {
    await client.del(key);
    throw new TooManyRequestsError(
      "Too many failed attempts, please request a new OTP"
    );
  }

  const expected = Buffer.from(storedHash, "hex");
  const actual = Buffer.from(hashOtp(email, otp), "hex");
  const isValid = timingSafeEqual(expected, actual);

  if (isValid) {
    await client.del(key);
    return true;
  }

  // Percobaan terakhir gagal: hapus kode dan beri tahu bahwa harus minta OTP baru
  if (attempts >= OTP_MAX_ATTEMPTS) {
    await client.del(key);
    throw new TooManyRequestsError(
      "Too many failed attempts, please request a new OTP"
    );
  }
  return false;
};
