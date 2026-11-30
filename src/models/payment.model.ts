import { z } from "zod";
import {
  ONLINE_PAYMENT_METHOD,
  PAY_AT_STORE_METHOD,
  PAYMENT_METHODS,
} from "../utils/payment.js";

// Checkout keranjang: COD kurir dicek lagi di service (hanya untuk paket kurir)
export const paymentMethodSchema = z.enum(PAYMENT_METHODS, {
  error: () => `Payment method must be one of: ${PAYMENT_METHODS.join(", ")}`,
});

// Pesan langsung (sewa / beli ambil di toko): tidak ada kurir, jadi tidak ada COD kurir
const STORE_PAYMENT_METHODS = [ONLINE_PAYMENT_METHOD, PAY_AT_STORE_METHOD] as const;
export const storePaymentMethodSchema = z.enum(STORE_PAYMENT_METHODS, {
  error: () => `Payment method must be one of: ${STORE_PAYMENT_METHODS.join(", ")}`,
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
