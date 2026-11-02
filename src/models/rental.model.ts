import { z } from "zod";
import { buyerLocationSchema } from "./geo.model.js";

// Schema for creating a rental transaction
export const createRentalSchema = z
  .object({
    product_id: z.string().min(1, "Product ID is required"),
    tanggal_mulai: z.string().refine((date) => {
      const startDate = new Date(date);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return startDate >= today;
    }, "Start date must be today or in the future"),
    tanggal_selesai: z.string().refine((date) => {
      return new Date(date) > new Date();
    }, "End date must be in the future"),
    deposit_amount: z
      .number()
      .positive("Deposit amount must be positive")
      .optional(),
    payment_method: z.string().min(1, "Payment method is required").optional(), 
    buyer_location: buyerLocationSchema.optional(),
  })
  .refine(
    (data) => {
      const startDate = new Date(data.tanggal_mulai);
      const endDate = new Date(data.tanggal_selesai);
      return endDate > startDate;
    },
    {
      message: "End date must be after start date",
      path: ["tanggal_selesai"],
    }
  );

// Schema for updating rental transaction.
// status & deposit_status sengaja tidak ada: diubah lewat endpoint khusus pemilik/admin
// (PUT /:id/status, PUT /:id/deposit-status).
export const updateRentalSchema = z.object({
  tanggal_mulai: z
    .string()
    .refine((date) => {
      const startDate = new Date(date);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return startDate >= today;
    }, "Start date must be today or in the future")
    .optional(),
  tanggal_selesai: z
    .string()
    .refine((date) => {
      return new Date(date) > new Date();
    }, "End date must be in the future")
    .optional(),
  deposit_amount: z
    .number()
    .positive("Deposit amount must be positive")
    .optional(),
  payment_method: z.string().min(1, "Payment method is required").optional(), // ✅ TAMBAHAN BARU
});

// Schema for rental query parameters
export const rentalQuerySchema = z.object({
  page: z.string().transform(Number).default(1),
  limit: z.string().transform(Number).default(10),
  status: z.enum(["pending", "confirmed", "completed", "cancelled"]).optional(),
  deposit_status: z.enum(["pending", "paid", "refunded"]).optional(),
  user_id: z.string().optional(),
  product_id: z.string().optional(),
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  payment_method: z.string().optional(), // ✅ TAMBAHAN BARU untuk filtering
  fulfillment_status: z
    .enum(["diproses", "siap_diambil", "diantar", "sampai"])
    .optional(),
});

// Schema for updating fulfillment (pengiriman/pengambilan) status
export const updateFulfillmentStatusSchema = z.object({
  fulfillment_status: z.enum(["diproses", "siap_diambil", "diantar", "sampai"], {
    error: () =>
      "Fulfillment status must be 'diproses', 'siap_diambil', 'diantar', or 'sampai'",
  }),
});

// Schema for updating deposit status
export const updateDepositStatusSchema = z.object({
  deposit_status: z.enum(["pending", "paid", "refunded"], {
    error: () => "Deposit status must be 'pending', 'paid', or 'refunded'",
  }),
});

// Schema for updating rental status
export const updateRentalStatusSchema = z.object({
  status: z.enum(["pending", "confirmed", "completed", "cancelled"], {
    error: () => "Status must be 'pending', 'confirmed', 'completed', or 'cancelled'",
  }),
});

export type CreateRentalInput = z.infer<typeof createRentalSchema>;
export type UpdateRentalInput = z.infer<typeof updateRentalSchema>;
