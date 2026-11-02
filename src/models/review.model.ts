import { z } from "zod";

// Schema for creating a review
export const createReviewSchema = z.object({
  product_id: z.string().min(1, "Product ID is required"),
  rating: z
    .number()
    .int()
    .min(1, "Rating must be at least 1")
    .max(5, "Rating must be at most 5"),
  comment: z
    .string()
    .min(5, "Comment must be at least 5 characters")
    .optional(),
});

// Schema for updating a review
export const updateReviewSchema = z.object({
  rating: z
    .number()
    .int()
    .min(1, "Rating must be at least 1")
    .max(5, "Rating must be at most 5")
    .optional(),
  comment: z
    .string()
    .min(5, "Comment must be at least 5 characters")
    .nullable()
    .optional(),
});

// Schema for review query parameters
export const reviewQuerySchema = z.object({
  page: z.string().transform(Number).default(1),
  limit: z.string().transform(Number).default(10),
  product_id: z.string().optional(),
  user_id: z.string().optional(),
  min_rating: z.string().transform(Number).optional(),
  max_rating: z.string().transform(Number).optional(),
  sort_by: z
    .enum(["newest", "oldest", "highest_rating", "lowest_rating"])
    .default("newest"),
});

// Schema for product ID parameter
export const productReviewsSchema = z.object({
  product_id: z.string().min(1, "Product ID is required"),
});

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type UpdateReviewInput = z.infer<typeof updateReviewSchema>;
