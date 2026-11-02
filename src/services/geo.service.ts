import { isRedisReady, redis } from "../config/redis.js";
import { ServiceUnavailableError } from "../errors/AppError.js";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org";
const USER_AGENT = process.env.GEOCODER_USER_AGENT || "SobatKamera/1.0 (portfolio project)";
const CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;
const MIN_INTERVAL_MS = 1_000;
const REQUEST_TIMEOUT_MS = 8_000;

export type Place = { lat: number; lng: number; label: string };
export type ReversePlace = { alamat: string };

// Antrean sederhana: setiap request menunggu request sebelumnya + jeda 1 detik
let queue: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

const throttled = <T>(task: () => Promise<T>): Promise<T> => {
  const run = queue.then(async () => {
    const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();
    return task();
  });
  queue = run.catch(() => {});
  return run;
};

const nominatim = async <T>(path: string, params: Record<string, string>) => {
  const url = `${NOMINATIM_URL}${path}?${new URLSearchParams({ format: "jsonv2", ...params })}`;
  try {
    const res = await throttled(() =>
      fetch(url, {
        headers: { "User-Agent": USER_AGENT, "Accept-Language": "id" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } catch (error) {
    console.error("[geo] Nominatim request failed:", error.message);
    throw new ServiceUnavailableError("Location service is unavailable, please try again");
  }
};

// Fail-open seperti cache produk: kalau Redis mati, langsung tanya Nominatim
const cached = async <T>(key: string, load: () => Promise<T>): Promise<T> => {
  const fullKey = `cache:geo:${key}`;
  if (redis && isRedisReady()) {
    try {
      const hit = await redis.get(fullKey);
      if (hit !== null) return JSON.parse(hit) as T;
    } catch (error) {
      console.error("[geo] Cache read failed:", error.message);
    }
  }

  const value = await load();
  if (redis && isRedisReady()) {
    redis
      .set(fullKey, JSON.stringify(value), "EX", CACHE_TTL_SECONDS)
      .catch((error) => console.error("[geo] Cache write failed:", error.message));
  }
  return value;
};

type NominatimSearchResult = { lat: string; lon: string; display_name: string };

// Nama tempat -> koordinat, mis. "Kota Bandung, Jawa Barat" (hanya di Indonesia)
export const searchPlace = (query: string) =>
  cached(`search:${query.toLowerCase()}`, async (): Promise<Place | null> => {
    const results = await nominatim<NominatimSearchResult[]>("/search", {
      q: query,
      countrycodes: "id",
      limit: "1",
    });
    const first = results[0];
    return first
      ? { lat: Number(first.lat), lng: Number(first.lon), label: first.display_name }
      : null;
  });

type NominatimReverseResult = {
  display_name?: string;
  address?: Record<string, string | undefined>;
};

// Koordinat -> alamat singkat (jalan, kelurahan, kecamatan) untuk saran alamat toko
export const reversePlace = (lat: number, lng: number) => {
  // ±11 meter; titik yang hampir sama memakai cache yang sama
  const key = `reverse:${lat.toFixed(4)},${lng.toFixed(4)}`;
  return cached(key, async (): Promise<ReversePlace | null> => {
    const result = await nominatim<NominatimReverseResult>("/reverse", {
      lat: String(lat),
      lon: String(lng),
      zoom: "18",
      addressdetails: "1",
    });
    if (!result.display_name) return null;

    const a = result.address ?? {};
    const street = [a.road, a.house_number].filter(Boolean).join(" ");
    const parts = [
      street,
      a.neighbourhood ?? a.village ?? a.suburb,
      a.city_district ?? a.municipality,
    ].filter(Boolean);
    const alamat = parts.length >= 2 ? parts.join(", ") : result.display_name;
    return { alamat: alamat.slice(0, 255) };
  });
};
