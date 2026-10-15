import { z } from "zod";

// Schema for notification query parameters
export const notificationQuerySchema = z.object({
  page: z.string().transform(Number).default(1),
  limit: z.string().transform(Number).default(20),
  type: z.enum(["order", "rental_deadline", "payment_deadline"]).optional(),
  // "transaksi" = notifikasi status pesanan, "tenggat" = tenggat sewa & pembayaran
  category: z.enum(["transaksi", "tenggat"]).optional(),
  is_read: z.enum(["true", "false"]).optional(),
});
