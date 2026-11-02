-- CreateEnum
CREATE TYPE "public"."PaymentStatus" AS ENUM ('pending', 'paid', 'expired');

-- CreateTable: satu tagihan Xendit per checkout
CREATE TABLE "public"."Payment" (
    "payment_id" TEXT NOT NULL,
    "xendit_invoice_id" TEXT,
    "invoice_url" TEXT,
    "amount" DECIMAL(65,30) NOT NULL,
    "status" "public"."PaymentStatus" NOT NULL DEFAULT 'pending',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "paid_at" TIMESTAMP(3),
    "payment_channel" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("payment_id")
);

-- AlterTable
ALTER TABLE "public"."RentalTransaction" ADD COLUMN "payment_id" TEXT;

-- AlterTable
ALTER TABLE "public"."SaleTransaction" ADD COLUMN "payment_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Payment_xendit_invoice_id_key" ON "public"."Payment"("xendit_invoice_id");

-- CreateIndex
CREATE INDEX "Payment_user_id_created_at_idx" ON "public"."Payment"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "RentalTransaction_payment_id_idx" ON "public"."RentalTransaction"("payment_id");

-- CreateIndex
CREATE INDEX "SaleTransaction_payment_id_idx" ON "public"."SaleTransaction"("payment_id");

-- AddForeignKey
ALTER TABLE "public"."Payment" ADD CONSTRAINT "Payment_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RentalTransaction" ADD CONSTRAINT "RentalTransaction_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "public"."Payment"("payment_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SaleTransaction" ADD CONSTRAINT "SaleTransaction_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "public"."Payment"("payment_id") ON DELETE SET NULL ON UPDATE CASCADE;
