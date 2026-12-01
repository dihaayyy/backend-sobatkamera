-- Jumlah unit untuk pembelian (sewa tetap 1 unit per pesanan). Data lama = 1.
ALTER TABLE "CartItem" ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "SaleTransaction" ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 1;
