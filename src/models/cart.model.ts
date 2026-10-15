import { z } from "zod";

// Schema for adding a product to the cart
export const addToCartSchema = z
  .object({
    product_id: z.string().min(1, "Product ID is required"),
    mode: z.enum(["sewa", "beli"], {
      error: () => "Mode must be 'sewa' or 'beli'",
    }),
    rental_days: z
      .number()
      .int()
      .min(1, "Rental days must be at least 1")
      .max(90, "Rental days must be at most 90")
      .optional(),
  })
  .refine((data) => data.mode === "beli" || data.rental_days !== undefined, {
    message: "Rental days is required for rental items",
    path: ["rental_days"],
  });

// Schema for updating a cart item
export const updateCartItemSchema = z.object({
  rental_days: z
    .number()
    .int()
    .min(1, "Rental days must be at least 1")
    .max(90, "Rental days must be at most 90"),
});

// Schema for adding a product to the wishlist
export const addToWishlistSchema = z.object({
  product_id: z.string().min(1, "Product ID is required"),
});

// Schema for wishlist query parameters
export const wishlistQuerySchema = z.object({
  page: z.string().transform(Number).default(1),
  limit: z.string().transform(Number).default(20),
});

export type AddToCartInput = z.infer<typeof addToCartSchema>;
