import type { CorsOptions } from "cors";

export const isProduction = process.env.NODE_ENV === "production";

// Domain frontend yang boleh memanggil API dari browser, dipisah koma.
// Contoh: CORS_ORIGINS=https://sobatkamera.vercel.app,https://www.sobatkamera.com
const DEV_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"];

const allowedOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

if (allowedOrigins.length === 0) {
  if (isProduction) {
    console.warn(
      "[security] CORS_ORIGINS belum diatur: browser dari domain lain tidak bisa memanggil API"
    );
  } else {
    allowedOrigins.push(...DEV_ORIGINS);
  }
}

export const corsOptions: CorsOptions = {
  // Request tanpa Origin (curl, Postman, fetch dari server Next.js) tidak dibatasi CORS
  origin: (origin, callback) => {
    callback(null, !origin || allowedOrigins.includes(origin));
  },
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  // Browser mengingat hasil preflight (OPTIONS) selama 10 menit, jadi tidak perlu
  // preflight sebelum setiap request. Chrome membatasi maksimal 2 jam.
  maxAge: 600,
};

// Batas ukuran body JSON/form. API hanya menerima JSON kecil (gambar berupa URL).
export const BODY_LIMIT = process.env.BODY_LIMIT ?? "100kb";

// Jumlah proxy di depan server, agar req.ip berisi IP asli pengguna (dibutuhkan rate limiter).
// Hanya aktif kalau memang di belakang proxy; kalau tidak, header X-Forwarded-For bisa dipalsukan.
// Di Vercel otomatis 1. Selain itu atur TRUST_PROXY (mis. 1) sesuai hosting.
export const getTrustProxy = (): number | false => {
  if (process.env.TRUST_PROXY !== undefined) {
    const hops = Number(process.env.TRUST_PROXY);
    return Number.isInteger(hops) && hops > 0 ? hops : false;
  }
  return process.env.VERCEL ? 1 : false;
};
