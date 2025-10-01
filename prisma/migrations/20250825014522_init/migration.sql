/*
  Warnings:

  - You are about to drop the column `stok` on the `Product` table. All the data in the column will be lost.
  - Added the required column `stok_jual` to the `Product` table without a default value. This is not possible if the table is not empty.
  - Added the required column `stok_sewa` to the `Product` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "public"."DepositStatus" AS ENUM ('pending', 'paid', 'refunded');

-- AlterTable
ALTER TABLE "public"."Product" DROP COLUMN "stok",
ADD COLUMN     "stok_jual" INTEGER NOT NULL,
ADD COLUMN     "stok_sewa" INTEGER NOT NULL;

-- AlterTable
ALTER TABLE "public"."RentalTransaction" ADD COLUMN     "deposit_amount" DECIMAL(65,30),
ADD COLUMN     "deposit_status" "public"."DepositStatus" NOT NULL DEFAULT 'pending';

-- CreateTable
CREATE TABLE "public"."Review" (
    "review_id" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("review_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Review_user_id_product_id_key" ON "public"."Review"("user_id", "product_id");

-- AddForeignKey
ALTER TABLE "public"."Review" ADD CONSTRAINT "Review_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Review" ADD CONSTRAINT "Review_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."Product"("product_id") ON DELETE RESTRICT ON UPDATE CASCADE;
