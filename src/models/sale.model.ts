import { z } from "zod";
import { lockedPaymentMethodSchema, storePaymentMethodSchema } from "./payment.model.js";

// Schema for creating a sale transaction (pesan langsung = ambil di toko;
// pengiriman kurir lewat checkout keranjang)
export const createSaleSchema = z.object({
  product_id: z.string().min(1, "Product ID is required"),
  payment_method: storePaymentMethodSchema,
  shipping_address: z.string().min(10, "Shipping address must be at least 10 characters").optional()
});

// Schema for updating sale transaction (oleh pembeli).
// status sengaja tidak ada: diubah lewat PUT /:id/status oleh pemilik/admin.
export const updateSaleSchema = z.object({
  payment_method: lockedPaymentMethodSchema,
  shipping_address: z.string().min(10, "Shipping address must be at least 10 characters").optional()
});

// Schema for sale query parameters
export const saleQuerySchema = z.object({
  page: z.string().transform(Number).default(1),
  limit: z.string().transform(Number).default(10),
  status: z.enum(["pending", "confirmed", "completed", "cancelled"]).optional(),
  user_id: z.string().optional(),
  product_id: z.string().optional(),
  payment_method: z.string().optional(),
  fulfillment_status: z
    .enum(["diproses", "siap_diambil", "diantar", "sampai"])
    .optional()
});

// Schema for updating sale status
export const updateSaleStatusSchema = z.object({
  status: z.enum(["pending", "confirmed", "completed", "cancelled"], {
    error: () => "Status must be 'pending', 'confirmed', 'completed', or 'cancelled'"
  })
});

export type CreateSaleInput = z.infer<typeof createSaleSchema>;
export type UpdateSaleInput = z.infer<typeof updateSaleSchema>;
