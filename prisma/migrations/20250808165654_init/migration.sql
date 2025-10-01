-- AlterTable
ALTER TABLE "public"."Product" ADD COLUMN     "is_verified" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "public"."User" ADD COLUMN     "is_verified" BOOLEAN NOT NULL DEFAULT false;
