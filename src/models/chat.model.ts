import { z } from "zod";

// Schema for starting a conversation (dengan pemilik produk atau user tertentu)
export const startConversationSchema = z
  .object({
    product_id: z.string().min(1).optional(),
    recipient_id: z.string().min(1).optional(),
    message: z.string().trim().min(1).max(2000).optional(),
  })
  .refine((data) => data.product_id || data.recipient_id, {
    message: "Either product_id or recipient_id is required",
    path: ["product_id"],
  });

// Schema for sending a message
export const sendMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(2000, "Message must be at most 2000 characters"),
});

// Schema for message query parameters
export const messageQuerySchema = z.object({
  page: z.string().transform(Number).default(1),
  limit: z.string().transform(Number).default(30),
});

export type StartConversationInput = z.infer<typeof startConversationSchema>;
