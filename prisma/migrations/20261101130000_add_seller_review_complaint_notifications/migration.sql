-- AlterEnum
ALTER TYPE "public"."NotificationType" ADD VALUE 'review_received';
ALTER TYPE "public"."NotificationType" ADD VALUE 'complaint_received';

-- AlterTable
ALTER TABLE "public"."Notification" ADD COLUMN "rating" INTEGER,
ADD COLUMN "note" TEXT;
