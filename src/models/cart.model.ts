import { z } from "zod";
import { buyerLocationSchema } from "./geo.model.js";
import { paymentMethodSchema } from "./payment.model.js";
import { courierChoiceSchema, postalCodeSchema } from "./shipping.model.js";

export const MAX_CART_QUANTITY = 99;

// Jumlah unit, khusus beli (sewa selalu 1 unit per pesanan)
const quantitySchema = z
  .number()
  .int("Quantity must be a whole number")
  .min(1, "Quantity must be at least 1")
  .max(MAX_CART_QUANTITY, `Quantity must be at most ${MAX_CART_QUANTITY}`);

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
    // Ditambahkan ke jumlah yang sudah ada di keranjang (seperti marketplace pada umumnya)
    quantity: quantitySchema.optional(),
    replace_quantity: z.boolean().optional(),
  })
  .refine((data) => data.mode === "beli" || data.rental_days !== undefined, {
    message: "Rental days is required for rental items",
    path: ["rental_days"],
  })
  .refine((data) => data.mode === "beli" || data.quantity === undefined, {
    message: "Only purchased items have a quantity",
    path: ["quantity"],
  });

export const updateCartItemSchema = z
  .object({
    mode: z
      .enum(["sewa", "beli"], {
        error: () => "Mode must be 'sewa' or 'beli'",
      })
      .optional(),
    rental_days: z
      .number()
      .int()
      .min(1, "Rental days must be at least 1")
      .max(90, "Rental days must be at most 90")
      .optional(),
    quantity: quantitySchema.optional(),
  })
  .refine(
    (data) =>
      data.mode !== undefined || data.rental_days !== undefined || data.quantity !== undefined,
    { message: "Mode, rental days, or quantity is required" }
  );

export const MAX_CHECKOUT_ITEMS = 20;

export const checkoutCartSchema = z
  .object({
    items: z
      .array(
        z.object({
          cart_item_id: z.string().min(1, "Cart item ID is required"),
          tanggal_mulai: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be in YYYY-MM-DD format")
            .refine((date) => {
              const today = new Date();
              today.setHours(0, 0, 0, 0);
              return new Date(date) >= today;
            }, "Start date must be today or in the future")
            .optional(),
          expected_price: z.number().nonnegative().optional(),
        })
      )
      .min(1, "Select at least one item to checkout")
      .max(MAX_CHECKOUT_ITEMS, `At most ${MAX_CHECKOUT_ITEMS} items per checkout`),
    payment_method: paymentMethodSchema,
    // Khusus item beli: ambil di toko (default) atau kirim via kurir
    shipping_method: z.enum(["PICKUP", "COURIER"]).default("PICKUP"),
    shipping_address: z
      .string()
      .trim()
      .min(10, "Shipping address must be at least 10 characters")
      .optional(),
    shipping_postal_code: postalCodeSchema.optional(),
    // Pilihan kurir per toko (satu paket per toko); harga dicek ulang di server
    couriers: z.array(courierChoiceSchema).max(MAX_CHECKOUT_ITEMS).optional(),
    buyer_location: buyerLocationSchema.optional(),
  })
  .refine(
    (data) =>
      data.shipping_method !== "COURIER" ||
      (data.shipping_address !== undefined && data.shipping_postal_code !== undefined),
    {
      message: "Shipping address and postal code are required for courier delivery",
      path: ["shipping_address"],
    }
  )
  .refine(
    (data) => new Set(data.items.map((item) => item.cart_item_id)).size === data.items.length,
    { message: "Each cart item can only be checked out once", path: ["items"] }
  );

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
export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;
export type CheckoutCartInput = z.input<typeof checkoutCartSchema>;
