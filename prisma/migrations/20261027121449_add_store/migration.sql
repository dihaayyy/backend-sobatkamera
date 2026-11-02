-- CreateTable
CREATE TABLE "Store" (
    "store_id" TEXT NOT NULL,
    "nama_toko" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "kota" TEXT NOT NULL,
    "alamat" TEXT,
    "deskripsi" TEXT,
    "no_whatsapp" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "activated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "owner_id" TEXT NOT NULL,

    CONSTRAINT "Store_pkey" PRIMARY KEY ("store_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Store_slug_key" ON "Store"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Store_owner_id_key" ON "Store"("owner_id");

-- AddForeignKey
ALTER TABLE "Store" ADD CONSTRAINT "Store_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "User"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: buatkan toko untuk user yang sudah punya produk sebelum fitur toko ada,
-- supaya mereka tetap bisa menambah produk. Nama toko = nama akun (bisa diubah nanti),
-- kota = kota produk terakhirnya, slug = nama + 6 karakter terakhir user_id agar pasti unik.
INSERT INTO "Store" ("store_id", "nama_toko", "slug", "kota", "owner_id", "activated_at", "updated_at")
SELECT
  gen_random_uuid()::text,
  u."name",
  COALESCE(
    NULLIF(trim(both '-' from regexp_replace(lower(u."name"), '[^a-z0-9]+', '-', 'g')), ''),
    'toko'
  ) || '-' || right(u."user_id", 6),
  COALESCE(
    (SELECT p."kota" FROM "Product" p
     WHERE p."owner_id" = u."user_id" AND p."kota" IS NOT NULL
     ORDER BY p."created_at" DESC
     LIMIT 1),
    '-'
  ),
  u."user_id",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "User" u
WHERE EXISTS (SELECT 1 FROM "Product" p WHERE p."owner_id" = u."user_id");
