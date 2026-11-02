-- AlterEnum
ALTER TYPE "public"."ProductVerificationStatus" ADD VALUE 'rejected';

-- AlterEnum
ALTER TYPE "public"."NotificationType" ADD VALUE 'product_published';
ALTER TYPE "public"."NotificationType" ADD VALUE 'product_rejected';

-- AlterTable
ALTER TABLE "public"."Product" ADD COLUMN "rejection_reason" TEXT;

-- AlterTable: notifikasi produk tidak terkait transaksi sewa/beli
ALTER TABLE "public"."Notification" ALTER COLUMN "transaction_type" DROP NOT NULL;
