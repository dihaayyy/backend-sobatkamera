-- CreateIndex
CREATE INDEX "RentalTransaction_user_id_created_at_idx" ON "RentalTransaction"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "RentalTransaction_product_id_status_idx" ON "RentalTransaction"("product_id", "status");

-- CreateIndex
CREATE INDEX "RentalTransaction_status_payment_deadline_idx" ON "RentalTransaction"("status", "payment_deadline");

-- CreateIndex
CREATE INDEX "SaleTransaction_user_id_created_at_idx" ON "SaleTransaction"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "SaleTransaction_product_id_status_idx" ON "SaleTransaction"("product_id", "status");

-- CreateIndex
CREATE INDEX "SaleTransaction_status_payment_deadline_idx" ON "SaleTransaction"("status", "payment_deadline");
