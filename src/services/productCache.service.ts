import { createHash } from "node:crypto";
import { isRedisReady, redis } from "../config/redis.js";

// Cache daftar & detail produk di Redis.
//
// Invalidasi memakai nomor versi: setiap perubahan yang memengaruhi tampilan produk
// (data produk, stok, transaksi, ulasan) menaikkan versi, sehingga semua cache lama
// langsung tidak terpakai dan hilang sendiri setelah TTL. TTL juga jadi pengaman
// kalau ada perubahan yang lupa memanggil invalidateProductCache().
//
// Fail-open: kalau Redis mati, data langsung diambil dari database.
export const PRODUCT_CACHE_TTL_SECONDS = 5 * 60;

const VERSION_KEY = "cache:products:version";

// Kunci pendek dan stabil dari objek query (where/skip/take)
export const hashCacheKey = (value: unknown) =>
  createHash("sha1").update(JSON.stringify(value)).digest("hex");

// Ambil dari cache, atau jalankan load() lalu simpan hasilnya.
// Catatan: hasil dari cache sudah melewati JSON (Decimal & Date menjadi string),
// sama persis dengan yang diterima client. Jadi hanya untuk data yang langsung
// dikirim sebagai respons, bukan untuk dihitung lagi di server.
export const getCachedProducts = async <T>(
  key: string,
  load: () => Promise<T>
): Promise<T> => {
  if (!redis || !isRedisReady()) return load();

  let fullKey: string | undefined;
  try {
    // Versi dibaca SEBELUM load(): kalau ada perubahan di tengah jalan,
    // hasil lama tersimpan di versi lama yang sudah tidak dipakai.
    const version = (await redis.get(VERSION_KEY)) ?? "0";
    fullKey = `cache:products:v${version}:${key}`;
    const cached = await redis.get(fullKey);
    if (cached !== null) return JSON.parse(cached) as T;
  } catch (error) {
    console.error("[product-cache] Read failed:", error.message);
  }

  const value = await load();
  if (fullKey) {
    redis
      .set(fullKey, JSON.stringify(value), "EX", PRODUCT_CACHE_TTL_SECONDS)
      .catch((error) => console.error("[product-cache] Write failed:", error.message));
  }
  return value;
};

// Panggil SETELAH perubahan ter-commit ke database
export const invalidateProductCache = async () => {
  if (!redis || !isRedisReady()) return;
  try {
    await redis.incr(VERSION_KEY);
  } catch (error) {
    console.error("[product-cache] Invalidate failed:", error.message);
  }
};
