import { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../errors/AppError.js";
import type { CreateStoreInput, UpdateStoreInput } from "../models/store.model.js";
import { invalidateProductCache } from "./productCache.service.js";

// Data toko yang ikut ditampilkan bersama produk (katalog, detail, keranjang, chat)
// Koordinat ikut dikirim: lokasi toko memang publik (alamat pengambilan barang)
export const storeSummarySelect = {
  nama_toko: true,
  slug: true,
  provinsi: true,
  kota: true,
  latitude: true,
  longitude: true,
  radius_sewa_km: true,
} satisfies Prisma.StoreSelect;

const MAX_SLUG_ATTEMPTS = 5;

// "Lensa Jaya!" -> "lensa-jaya"
const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50) || "toko";

// Cari slug yang belum dipakai: lensa-jaya, lensa-jaya-2, lensa-jaya-3, ...
const findAvailableSlug = async (name: string) => {
  const base = slugify(name);
  const taken = await prisma.store.findMany({
    where: { slug: { startsWith: base } },
    select: { slug: true },
  });
  const takenSlugs = new Set(taken.map((store) => store.slug));

  if (!takenSlugs.has(base)) return base;
  let suffix = 2;
  while (takenSlugs.has(`${base}-${suffix}`)) suffix++;
  return `${base}-${suffix}`;
};

// 08123..., +62 812-3..., 628123... -> 628123... (format yang dipakai link wa.me)
const normalizeWhatsapp = (value: string | null | undefined) => {
  if (value === undefined || value === null) return value;
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
};

const isUniqueViolation = (error: unknown, field: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === "P2002" &&
  (error.meta?.target as string[] | undefined)?.includes(field);

// Get the logged in user's store (null jika belum mengaktifkan toko)
export const getMyStore = (userId: string) =>
  prisma.store.findUnique({ where: { owner_id: userId } });

// Activate a store for the logged in user
export const activateStore = async (userId: string, data: CreateStoreInput) => {
  const existing = await getMyStore(userId);
  if (existing) {
    throw new ConflictError("Store is already activated");
  }

  // Dua user bisa mendapat slug yang sama di saat bersamaan; ulangi dengan slug baru
  for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt++) {
    try {
      return await prisma.store.create({
        data: {
          owner_id: userId,
          nama_toko: data.nama_toko,
          slug: await findAvailableSlug(data.nama_toko),
          provinsi: data.provinsi,
          kota: data.kota,
          latitude: data.latitude,
          longitude: data.longitude,
          radius_sewa_km: data.radius_sewa_km,
          alamat: data.alamat,
          deskripsi: data.deskripsi,
          no_whatsapp: normalizeWhatsapp(data.no_whatsapp),
        },
      });
    } catch (error) {
      if (isUniqueViolation(error, "owner_id")) {
        throw new ConflictError("Store is already activated");
      }
      if (!isUniqueViolation(error, "slug") || attempt === MAX_SLUG_ATTEMPTS) {
        throw error;
      }
    }
  }

  throw new ConflictError("Could not generate a unique store URL, please try again");
};

// Update the logged in user's store.
// Slug sengaja tidak ikut berubah saat nama toko diganti, supaya link toko lama tetap jalan.
export const updateMyStore = async (userId: string, data: UpdateStoreInput) => {
  const store = await getMyStore(userId);
  if (!store) {
    throw new NotFoundError("Store has not been activated");
  }

  const updated = await prisma.store.update({
    where: { owner_id: userId },
    data: {
      nama_toko: data.nama_toko,
      provinsi: data.provinsi,
      kota: data.kota,
      latitude: data.latitude,
      longitude: data.longitude,
      radius_sewa_km: data.radius_sewa_km,
      alamat: data.alamat,
      deskripsi: data.deskripsi,
      no_whatsapp: normalizeWhatsapp(data.no_whatsapp),
    },
  });

  // Nama & lokasi toko ikut tampil di daftar produk yang di-cache
  const summaryChanged = (Object.keys(storeSummarySelect) as (keyof UpdateStoreInput)[]).some(
    (field) => data[field] !== undefined
  );
  if (summaryChanged) {
    await invalidateProductCache();
  }

  return updated;
};

// Dipakai sebelum menambah produk: penjual wajib punya toko yang aktif
export const assertActiveStore = async (userId: string) => {
  const store = await getMyStore(userId);
  if (!store) {
    throw new ForbiddenError("Activate your store before adding products");
  }
  if (!store.is_active) {
    throw new ForbiddenError("Your store has been deactivated by an admin");
  }
  return store;
};
