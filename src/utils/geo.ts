export type Coordinates = { lat: number; lng: number };

const EARTH_RADIUS_KM = 6371;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

// Jarak garis lurus dua titik di permukaan bumi (rumus Haversine), dalam km.
// Bukan jarak tempuh jalan, tapi cukup untuk mengurutkan dan membatasi jangkauan toko.
export const distanceKm = (from: Coordinates, to: Coordinates) => {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
};

// ?lat=...&lng=... -> lokasi pembeli - diabaikan kalau tidak lengkap atau tidak valid
export const parseBuyerLocation = (query: {
  lat?: unknown;
  lng?: unknown;
}): Coordinates | undefined => {
  if (!query.lat || !query.lng) return undefined;
  const lat = Number(query.lat);
  const lng = Number(query.lng);
  const valid =
    Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return valid ? { lat, lng } : undefined;
};

export type StoreLocation = {
  latitude: number | null;
  longitude: number | null;
  radius_sewa_km: number;
};

// Jarak pembeli ke toko dan apakah masih dalam jangkauan sewa toko itu.
// null kalau lokasi pembeli tidak diketahui atau toko belum menandai lokasinya di peta.
export const rentalReach = (store: StoreLocation | null | undefined, buyer?: Coordinates) => {
  if (!buyer || !store || store.latitude === null || store.longitude === null) {
    return { jarak_km: null, dalam_jangkauan_sewa: null };
  }
  const jarak = distanceKm(buyer, { lat: store.latitude, lng: store.longitude });
  return {
    jarak_km: Math.round(jarak * 10) / 10,
    dalam_jangkauan_sewa: jarak <= store.radius_sewa_km,
  };
};
