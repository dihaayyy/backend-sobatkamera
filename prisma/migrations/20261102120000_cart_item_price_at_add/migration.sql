-- AlterTable: harga satuan saat item ditambahkan ke keranjang (null untuk item lama)
ALTER TABLE "public"."CartItem" ADD COLUMN "price_at_add" DECIMAL(65,30);
