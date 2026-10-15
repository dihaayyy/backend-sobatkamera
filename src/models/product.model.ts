import { z } from "zod";

// Schema for creating a product
export const createProductSchema = z.object({
  nama_kamera: z.string().min(1, "Camera name is required"),
  deskripsi: z
    .string()
    .min(10, "Description must be at least 10 characters")
    .optional(),
  kategori: z.string().min(1, "Category cannot be empty").optional(),
  gambar: z.url("Image must be a valid URL").optional(),
  kota: z.string().min(1, "City cannot be empty").optional(),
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
  kategori: z.string().min(1, "Category cannot be empty").optional(),
  gambar: z.url("Image must be a valid URL").optional(),
  kota: z.string().min(1, "City cannot be empty").optional(),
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
  status: z.enum(["pending_verification", "published"]).optional(),
});

// Schema for product query parameters
export const productQuerySchema = z.object({
  page: z.string().transform(Number).default(1),
  limit: z.string().transform(Number).default(10),
  search: z.string().optional(),
  kategori: z.string().optional(),
  kota: z.string().optional(),
  min_price_sewa: z.string().transform(Number).optional(),
  max_price_sewa: z.string().transform(Number).optional(),
  min_price_jual: z.string().transform(Number).optional(),
  max_price_jual: z.string().transform(Number).optional(),
  status: z.enum(["pending_verification", "published"]).optional(),
  owner_id: z.string().optional(),
});
