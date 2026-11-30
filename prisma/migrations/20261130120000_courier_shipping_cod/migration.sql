-- CreateEnum
CREATE TYPE "ShippingMethod" AS ENUM ('PICKUP', 'COURIER');

-- CreateEnum
CREATE TYPE "ShippingStatus" AS ENUM ('awaiting_confirmation', 'booked', 'picked_up', 'in_transit', 'delivered', 'returned', 'cancelled');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'shipping_update';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "shipping_status" "ShippingStatus";

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "berat_gram" INTEGER NOT NULL DEFAULT 1000,
ADD COLUMN     "lebar_cm" INTEGER,
ADD COLUMN     "panjang_cm" INTEGER,
ADD COLUMN     "tinggi_cm" INTEGER;

-- AlterTable
ALTER TABLE "SaleTransaction" ADD COLUMN     "shipment_id" TEXT,
ADD COLUMN     "shipping_method" "ShippingMethod" NOT NULL DEFAULT 'PICKUP';

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "kode_pos" TEXT;

-- CreateTable
CREATE TABLE "Shipment" (
    "shipment_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_order_id" TEXT,
    "courier_code" TEXT NOT NULL,
    "courier_name" TEXT NOT NULL,
    "courier_service" TEXT NOT NULL,
    "courier_service_name" TEXT NOT NULL,
    "etd" TEXT,
    "shipping_cost" DECIMAL(65,30) NOT NULL,
    "weight_gram" INTEGER NOT NULL,
    "is_cod" BOOLEAN NOT NULL DEFAULT false,
    "cod_amount" DECIMAL(65,30),
    "cod_remitted_at" TIMESTAMP(3),
    "destination_address" TEXT NOT NULL,
    "destination_postal_code" TEXT NOT NULL,
    "destination_latitude" DOUBLE PRECISION,
    "destination_longitude" DOUBLE PRECISION,
    "tracking_number" TEXT,
    "status" "ShippingStatus" NOT NULL DEFAULT 'awaiting_confirmation',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,

    CONSTRAINT "Shipment_pkey" PRIMARY KEY ("shipment_id")
);

-- CreateTable
CREATE TABLE "ShipmentEvent" (
    "event_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "description" TEXT,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMP(3),
    "payload" JSONB NOT NULL,
    "shipment_id" TEXT NOT NULL,

    CONSTRAINT "ShipmentEvent_pkey" PRIMARY KEY ("event_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_provider_order_id_key" ON "Shipment"("provider_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_tracking_number_key" ON "Shipment"("tracking_number");

-- CreateIndex
CREATE INDEX "Shipment_buyer_id_created_at_idx" ON "Shipment"("buyer_id", "created_at");

-- CreateIndex
CREATE INDEX "Shipment_seller_id_created_at_idx" ON "Shipment"("seller_id", "created_at");

-- CreateIndex
CREATE INDEX "ShipmentEvent_shipment_id_occurred_at_idx" ON "ShipmentEvent"("shipment_id", "occurred_at");

-- CreateIndex
CREATE INDEX "SaleTransaction_shipment_id_idx" ON "SaleTransaction"("shipment_id");

-- AddForeignKey
ALTER TABLE "SaleTransaction" ADD CONSTRAINT "SaleTransaction_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "Shipment"("shipment_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "User"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "User"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShipmentEvent" ADD CONSTRAINT "ShipmentEvent_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "Shipment"("shipment_id") ON DELETE CASCADE ON UPDATE CASCADE;

