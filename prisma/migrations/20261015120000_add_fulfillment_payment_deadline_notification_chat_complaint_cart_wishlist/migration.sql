-- CreateEnum
CREATE TYPE "public"."FulfillmentStatus" AS ENUM ('diproses', 'siap_diambil', 'diantar', 'sampai');

-- CreateEnum
CREATE TYPE "public"."TransactionType" AS ENUM ('sewa', 'beli');

-- CreateEnum
CREATE TYPE "public"."NotificationType" AS ENUM ('order', 'rental_deadline', 'payment_deadline');

-- CreateEnum
CREATE TYPE "public"."ComplaintStatus" AS ENUM ('menunggu', 'diproses', 'selesai');

-- AlterTable
ALTER TABLE "public"."RentalTransaction" ADD COLUMN     "fulfillment_status" "public"."FulfillmentStatus" NOT NULL DEFAULT 'diproses',
ADD COLUMN     "paid_at" TIMESTAMP(3),
ADD COLUMN     "payment_deadline" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "public"."SaleTransaction" ADD COLUMN     "fulfillment_status" "public"."FulfillmentStatus" NOT NULL DEFAULT 'diproses',
ADD COLUMN     "paid_at" TIMESTAMP(3),
ADD COLUMN     "payment_deadline" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "public"."Notification" (
    "notification_id" TEXT NOT NULL,
    "type" "public"."NotificationType" NOT NULL,
    "transaction_type" "public"."TransactionType" NOT NULL,
    "order_status" "public"."FulfillmentStatus",
    "deadline" TIMESTAMP(3),
    "amount" DECIMAL(65,30),
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "rental_transaction_id" TEXT,
    "sale_transaction_id" TEXT,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("notification_id")
);

-- CreateTable
CREATE TABLE "public"."Conversation" (
    "conversation_id" TEXT NOT NULL,
    "last_message_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "buyer_id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "product_id" TEXT,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("conversation_id")
);

-- CreateTable
CREATE TABLE "public"."Message" (
    "message_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "conversation_id" TEXT NOT NULL,
    "sender_id" TEXT NOT NULL,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("message_id")
);

-- CreateTable
CREATE TABLE "public"."Complaint" (
    "complaint_id" TEXT NOT NULL,
    "issue" TEXT NOT NULL,
    "description" TEXT,
    "status" "public"."ComplaintStatus" NOT NULL DEFAULT 'menunggu',
    "response" TEXT,
    "has_unread_update" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "user_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "rental_transaction_id" TEXT,
    "sale_transaction_id" TEXT,

    CONSTRAINT "Complaint_pkey" PRIMARY KEY ("complaint_id")
);

-- CreateTable
CREATE TABLE "public"."CartItem" (
    "cart_item_id" TEXT NOT NULL,
    "mode" "public"."TransactionType" NOT NULL,
    "rental_days" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "user_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,

    CONSTRAINT "CartItem_pkey" PRIMARY KEY ("cart_item_id")
);

-- CreateTable
CREATE TABLE "public"."WishlistItem" (
    "wishlist_item_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,

    CONSTRAINT "WishlistItem_pkey" PRIMARY KEY ("wishlist_item_id")
);

-- CreateIndex
CREATE INDEX "Notification_user_id_is_read_idx" ON "public"."Notification"("user_id", "is_read");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_buyer_id_seller_id_key" ON "public"."Conversation"("buyer_id", "seller_id");

-- CreateIndex
CREATE INDEX "Message_conversation_id_created_at_idx" ON "public"."Message"("conversation_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "CartItem_user_id_product_id_mode_key" ON "public"."CartItem"("user_id", "product_id", "mode");

-- CreateIndex
CREATE UNIQUE INDEX "WishlistItem_user_id_product_id_key" ON "public"."WishlistItem"("user_id", "product_id");

-- AddForeignKey
ALTER TABLE "public"."Notification" ADD CONSTRAINT "Notification_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Notification" ADD CONSTRAINT "Notification_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."Product"("product_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Notification" ADD CONSTRAINT "Notification_rental_transaction_id_fkey" FOREIGN KEY ("rental_transaction_id") REFERENCES "public"."RentalTransaction"("rental_transaction_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Notification" ADD CONSTRAINT "Notification_sale_transaction_id_fkey" FOREIGN KEY ("sale_transaction_id") REFERENCES "public"."SaleTransaction"("sale_transaction_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Conversation" ADD CONSTRAINT "Conversation_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "public"."User"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Conversation" ADD CONSTRAINT "Conversation_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "public"."User"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Conversation" ADD CONSTRAINT "Conversation_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."Product"("product_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Message" ADD CONSTRAINT "Message_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."Conversation"("conversation_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Message" ADD CONSTRAINT "Message_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "public"."User"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Complaint" ADD CONSTRAINT "Complaint_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Complaint" ADD CONSTRAINT "Complaint_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."Product"("product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Complaint" ADD CONSTRAINT "Complaint_rental_transaction_id_fkey" FOREIGN KEY ("rental_transaction_id") REFERENCES "public"."RentalTransaction"("rental_transaction_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Complaint" ADD CONSTRAINT "Complaint_sale_transaction_id_fkey" FOREIGN KEY ("sale_transaction_id") REFERENCES "public"."SaleTransaction"("sale_transaction_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."CartItem" ADD CONSTRAINT "CartItem_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."CartItem" ADD CONSTRAINT "CartItem_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."Product"("product_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."WishlistItem" ADD CONSTRAINT "WishlistItem_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."WishlistItem" ADD CONSTRAINT "WishlistItem_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."Product"("product_id") ON DELETE CASCADE ON UPDATE CASCADE;

