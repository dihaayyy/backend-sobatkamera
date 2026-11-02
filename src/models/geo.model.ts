import { z } from "zod";

// GET /geo/search?q=Kota Bandung, Jawa Barat
export const geoSearchQuerySchema = z.object({
  q: z.string().trim().min(3, "Query must be at least 3 characters").max(120),
});

// Lokasi pembeli di body pesanan sewa
export const buyerLocationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

// GET /geo/reverse?lat=-6.9&lng=107.6
export const geoReverseQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});
