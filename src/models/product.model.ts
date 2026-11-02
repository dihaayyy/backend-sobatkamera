import { z } from "zod";

// Product Category List
export const KATEGORI_PRODUK = [
  "kamera",
  "action-cam",
  "drone",
  "lensa",
  "tripod",
  "gimbal",
  "lighting",
  "audio",
  "baterai",
  "memori",
  "tas",
  "lainnya",
] as const;

// Schema for Product Category
export const kategoriSchema = z.enum(KATEGORI_PRODUK, {
  error: () => `Kategori harus salah satu dari: ${KATEGORI_PRODUK.join(", ")}`,
});

// Gambar hanya boleh https://: mencegah mixed content dan skema berbahaya (javascript:, data:, http:)
const gambarSchema = z.url({
  protocol: /^https$/,
  error: "Image must be a valid https:// URL",
});

// Schema for creating a product
export const createProductSchema = z.object({
  nama_kamera: z.string().min(1, "Camera name is required"),
  deskripsi: z
    .string()
    .min(10, "Description must be at least 10 characters")
    .optional(),
  kategori: kategoriSchema.optional(),
  gambar: gambarSchema.optional(),
  stok_sewa: z
    .number()
    .int()
    .min(0, "Rental stock must be a non-negative integer"),
  stok_jual: z
    .number()
    .int()
    .min(0, "Sale stock must be a non-negative integer"),
  harga_sewa_per_hari: z
    .number()
    .positive("Rental price per day must be a positive number")
    .optional(),
  harga_jual: z
    .number()
    .positive("Sale price must be a positive number")
    .optional(),
});

// Schema for updating a product
export const updateProductSchema = z.object({
  nama_kamera: z.string().min(1, "Camera name is required").optional(),
  deskripsi: z
    .string()
    .min(10, "Description must be at least 10 characters")
    .optional(),
  kategori: kategoriSchema.optional(),
  gambar: gambarSchema.optional(),
  stok_sewa: z
    .number()
    .int()
    .min(0, "Rental stock must be a non-negative integer")
    .optional(),
  stok_jual: z
    .number()
    .int()
    .min(0, "Sale stock must be a non-negative integer")
    .optional(),
  harga_sewa_per_hari: z
    .number()
    .positive("Rental price per day must be a positive number")
    .optional(),
  harga_jual: z
    .number()
    .positive("Sale price must be a positive number")
    .optional(),
  expected_updated_at: z.iso.datetime({
    error: "expected_updated_at must be the product's updated_at timestamp",
  }),
});

// Schema for admin verification (PUT /products/:id/status).
export const updateProductStatusSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("published") }),
  z.object({
    status: z.literal("rejected"),
    rejection_reason: z // wajib ada alasan untuk reject
      .string()
      .trim()
      .min(10, "Rejection reason must be at least 10 characters")
      .max(500, "Rejection reason must be at most 500 characters"),
  }),
], { error: () => "Status must be 'published' or 'rejected'" });

export type UpdateProductStatusInput = z.infer<typeof updateProductStatusSchema>;

// Schema for product query parameters
export const productQuerySchema = z.object({
  page: z.string().transform(Number).default(1),
  limit: z.string().transform(Number).default(10),
  search: z.string().optional(),
  kategori: kategoriSchema.optional(),
  provinsi: z.string().optional(),
  kota: z.string().optional(),
  min_price_sewa: z.string().transform(Number).optional(),
  max_price_sewa: z.string().transform(Number).optional(),
  min_price_jual: z.string().transform(Number).optional(),
  max_price_jual: z.string().transform(Number).optional(),
  status: z.enum(["pending_verification", "published", "rejected"]).optional(),
  owner_id: z.string().optional(),
  // Lokasi pembeli (opsional, selalu berpasangan)
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  dalam_jangkauan: z.enum(["true", "false"]).optional(),
}).refine((query) => (query.lat === undefined) === (query.lng === undefined), {
  message: "lat and lng must be provided together",
  path: ["lat"],
});
