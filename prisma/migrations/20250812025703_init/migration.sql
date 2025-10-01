/*
  Warnings:

  - You are about to drop the column `is_verified` on the `Product` table. All the data in the column will be lost.
  - The `status` column on the `Product` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to drop the `Transaction` table. If the table is not empty, all the data it contains will be lost.
  - Added the required column `stok` to the `Product` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "public"."ProductVerificationStatus" AS ENUM ('pending_verification', 'published');

-- DropForeignKey
ALTER TABLE "public"."Transaction" DROP CONSTRAINT "Transaction_product_id_fkey";

-- DropForeignKey
ALTER TABLE "public"."Transaction" DROP CONSTRAINT "Transaction_user_id_fkey";

-- AlterTable
ALTER TABLE "public"."Product" DROP COLUMN "is_verified",
ADD COLUMN     "stok" INTEGER NOT NULL,
DROP COLUMN "status",
ADD COLUMN     "status" "public"."ProductVerificationStatus" NOT NULL DEFAULT 'pending_verification';

-- DropTable
DROP TABLE "public"."Transaction";

-- DropEnum
DROP TYPE "public"."ProductStatus";

-- DropEnum
DROP TYPE "public"."TransactionType";

-- CreateTable
CREATE TABLE "public"."RentalTransaction" (
    "rental_transaction_id" TEXT NOT NULL,
    "tanggal_mulai" TIMESTAMP(3) NOT NULL,
    "tanggal_selesai" TIMESTAMP(3) NOT NULL,
    "total_harga" DECIMAL(65,30) NOT NULL,
    "status" "public"."TransactionStatus" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,

    CONSTRAINT "RentalTransaction_pkey" PRIMARY KEY ("rental_transaction_id")
);

-- CreateTable
CREATE TABLE "public"."SaleTransaction" (
    "sale_transaction_id" TEXT NOT NULL,
    "total_harga" DECIMAL(65,30) NOT NULL,
    "payment_method" TEXT,
    "shipping_address" TEXT,
    "status" "public"."TransactionStatus" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,

    CONSTRAINT "SaleTransaction_pkey" PRIMARY KEY ("sale_transaction_id")
);

-- AddForeignKey
ALTER TABLE "public"."RentalTransaction" ADD CONSTRAINT "RentalTransaction_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RentalTransaction" ADD CONSTRAINT "RentalTransaction_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."Product"("product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SaleTransaction" ADD CONSTRAINT "SaleTransaction_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SaleTransaction" ADD CONSTRAINT "SaleTransaction_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."Product"("product_id") ON DELETE RESTRICT ON UPDATE CASCADE;
