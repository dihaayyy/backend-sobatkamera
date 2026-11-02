-- Lokasi toko: provinsi, titik di peta, dan radius jangkauan sewa
ALTER TABLE "Store" ADD COLUMN "provinsi" TEXT,
ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION,
ADD COLUMN "radius_sewa_km" INTEGER NOT NULL DEFAULT 25;

-- Backfill: toko yang kotanya belum diisi ("-") memakai kota produk terakhirnya,
-- supaya informasi kota tidak hilang saat kolom Product.kota dihapus di bawah.
UPDATE "Store" s
SET "kota" = p."kota"
FROM (
  SELECT DISTINCT ON ("owner_id") "owner_id", "kota"
  FROM "Product"
  WHERE "kota" IS NOT NULL AND trim("kota") <> ''
  ORDER BY "owner_id", "created_at" DESC
) p
WHERE s."owner_id" = p."owner_id" AND s."kota" = '-';

-- Lokasi produk sekarang selalu diambil dari tokonya
ALTER TABLE "Product" DROP COLUMN "kota";
