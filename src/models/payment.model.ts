import { z } from "zod";
import { PAYMENT_METHODS } from "../utils/payment.js";

export const paymentMethodSchema = z.enum(PAYMENT_METHODS, {
  error: () => `Payment method must be one of: ${PAYMENT_METHODS.join(", ")}`,
});

export const lockedPaymentMethodSchema = z
  .undefined({ error: () => "Payment method cannot be changed after ordering" })
  .optional();

// POST /payments/pay: tombol "Bayar sekarang" di detail pesanan
export const payOrderSchema = z.object({
  type: z.enum(["sewa", "beli"], { error: () => "Type must be 'sewa' or 'beli'" }),
  order_id: z.string().min(1, "Order ID is required"),
});

export type PayOrderInput = z.infer<typeof payOrderSchema>;
