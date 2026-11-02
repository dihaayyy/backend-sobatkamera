import { z } from "zod";

// Schema for creating a complaint (pilih salah satu transaksi)
export const createComplaintSchema = z
  .object({
    rental_transaction_id: z.string().min(1).optional(),
    sale_transaction_id: z.string().min(1).optional(),
    issue: z
      .string()
      .trim()
      .min(5, "Issue must be at least 5 characters")
      .max(150, "Issue must be at most 150 characters"),
    description: z.string().trim().max(2000).optional(),
  })
  .refine(
    (data) => Boolean(data.rental_transaction_id) !== Boolean(data.sale_transaction_id),
    {
      message: "Provide exactly one of rental_transaction_id or sale_transaction_id",
      path: ["rental_transaction_id"],
    }
  );

// Schema for updating complaint status (penjual/admin)
export const updateComplaintStatusSchema = z.object({
  status: z.enum(["menunggu", "diproses", "selesai"], {
    error: () => "Status must be 'menunggu', 'diproses', or 'selesai'",
  }),
  response: z.string().trim().max(2000).optional(),
});

// Schema for complaint query parameters
export const complaintQuerySchema = z.object({
  page: z.string().transform(Number).default(1),
  limit: z.string().transform(Number).default(10),
  status: z.enum(["menunggu", "diproses", "selesai"]).optional(),
});

export type CreateComplaintInput = z.infer<typeof createComplaintSchema>;
export type UpdateComplaintStatusInput = z.infer<typeof updateComplaintStatusSchema>;
