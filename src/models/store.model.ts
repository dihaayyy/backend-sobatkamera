import { z } from "zod";

// Nomor WhatsApp Indonesia: 08xx, 628xx, +628xx, atau "+62 812-..." (spasi/strip boleh)
const WHATSAPP_PATTERN = /^(\+?62|0)[\s-]?8[0-9\s-]{7,15}$/;

const storeFields = {
  nama_toko: z
    .string()
    .trim()
    .min(3, "Store name must be at least 3 characters")
    .max(50, "Store name must be at most 50 characters"),
  kota: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(60, "City must be at most 60 characters"),
  alamat: z
    .string()
    .trim()
    .min(10, "Address must be at least 10 characters")
    .max(255, "Address must be at most 255 characters")
    .optional(),
  deskripsi: z
    .string()
    .trim()
    .max(500, "Description must be at most 500 characters")
    .optional(),
  no_whatsapp: z
    .string()
    .trim()
    .regex(WHATSAPP_PATTERN, "WhatsApp number must be a valid Indonesian number")
    .optional(),
};

// Schema for activating a store
export const createStoreSchema = z.object(storeFields);

// Schema for updating a store (minimal satu field diisi)
export const updateStoreSchema = z
  .object({
    nama_toko: storeFields.nama_toko.optional(),
    kota: storeFields.kota.optional(),
    // null = kosongkan field opsional
    alamat: storeFields.alamat.nullable(),
    deskripsi: storeFields.deskripsi.nullable(),
    no_whatsapp: storeFields.no_whatsapp.nullable(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "At least one field must be provided",
  });

export type CreateStoreInput = z.infer<typeof createStoreSchema>;
export type UpdateStoreInput = z.infer<typeof updateStoreSchema>;
