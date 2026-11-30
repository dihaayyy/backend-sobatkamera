import { z } from "zod";
import { isKotaInProvinsi } from "../data/wilayah.js";

// Nomor WhatsApp Indonesia: 08xx, 628xx, +628xx, atau "+62 812-..." (spasi/strip boleh)
const WHATSAPP_PATTERN = /^(\+?62|0)[\s-]?8[0-9\s-]{7,15}$/;

// Kotak kasar yang mencakup seluruh Indonesia (Sabang - Merauke, Miangas - Rote)
const INDONESIA_BOUNDS = { minLat: -11.5, maxLat: 6.5, minLng: 94.5, maxLng: 141.5 };

export const MIN_RADIUS_SEWA_KM = 1;
export const MAX_RADIUS_SEWA_KM = 100;

const storeFields = {
  nama_toko: z
    .string()
    .trim()
    .min(3, "Store name must be at least 3 characters")
    .max(50, "Store name must be at most 50 characters"),
  provinsi: z.string().trim().min(1, "Province is required"),
  kota: z.string().trim().min(1, "City is required"),
  latitude: z
    .number()
    .min(INDONESIA_BOUNDS.minLat, "Store location must be in Indonesia")
    .max(INDONESIA_BOUNDS.maxLat, "Store location must be in Indonesia"),
  longitude: z
    .number()
    .min(INDONESIA_BOUNDS.minLng, "Store location must be in Indonesia")
    .max(INDONESIA_BOUNDS.maxLng, "Store location must be in Indonesia"),
  radius_sewa_km: z
    .number()
    .int("Rental radius must be a whole number")
    .min(MIN_RADIUS_SEWA_KM, `Rental radius must be at least ${MIN_RADIUS_SEWA_KM} km`)
    .max(MAX_RADIUS_SEWA_KM, `Rental radius must be at most ${MAX_RADIUS_SEWA_KM} km`),
  alamat: z
    .string()
    .trim()
    .min(10, "Address must be at least 10 characters")
    .max(255, "Address must be at most 255 characters")
    .optional(),
  kode_pos: z
    .string()
    .trim()
    .regex(/^\d{5}$/, "Postal code must be 5 digits")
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

type LocationFields = {
  provinsi?: string;
  kota?: string;
  latitude?: number;
  longitude?: number;
};

// Kota harus dari daftar resmi provinsinya, dan koordinat selalu dikirim berpasangan
const checkLocation = (data: LocationFields, ctx: z.RefinementCtx) => {
  if ((data.provinsi === undefined) !== (data.kota === undefined)) {
    ctx.addIssue({
      code: "custom",
      path: [data.provinsi === undefined ? "provinsi" : "kota"],
      message: "Province and city must be provided together",
    });
  } else if (
    data.provinsi !== undefined &&
    data.kota !== undefined &&
    !isKotaInProvinsi(data.provinsi, data.kota)
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["kota"],
      message: "City is not part of the selected province",
    });
  }

  if ((data.latitude === undefined) !== (data.longitude === undefined)) {
    ctx.addIssue({
      code: "custom",
      path: [data.latitude === undefined ? "latitude" : "longitude"],
      message: "Latitude and longitude must be provided together",
    });
  }
};

// Schema for activating a store
export const createStoreSchema = z
  .object({
    ...storeFields,
    radius_sewa_km: storeFields.radius_sewa_km.optional(),
  })
  .superRefine(checkLocation);

// Schema for updating a store (minimal satu field diisi)
export const updateStoreSchema = z
  .object({
    nama_toko: storeFields.nama_toko.optional(),
    provinsi: storeFields.provinsi.optional(),
    kota: storeFields.kota.optional(),
    latitude: storeFields.latitude.optional(),
    longitude: storeFields.longitude.optional(),
    radius_sewa_km: storeFields.radius_sewa_km.optional(),
    // null = kosongkan field opsional
    alamat: storeFields.alamat.nullable(),
    kode_pos: storeFields.kode_pos.nullable(),
    deskripsi: storeFields.deskripsi.nullable(),
    no_whatsapp: storeFields.no_whatsapp.nullable(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "At least one field must be provided",
  })
  .superRefine(checkLocation);

export type CreateStoreInput = z.infer<typeof createStoreSchema>;
export type UpdateStoreInput = z.infer<typeof updateStoreSchema>;
