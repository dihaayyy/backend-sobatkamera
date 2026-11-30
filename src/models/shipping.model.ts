import { z } from "zod";
import { buyerLocationSchema } from "./geo.model.js";

export const postalCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{5}$/, "Postal code must be 5 digits");

// Kurir yang dipilih pembeli untuk paket dari satu toko
export const courierChoiceSchema = z.object({
  seller_id: z.string().min(1, "Seller ID is required"),
  courier_code: z.string().min(1, "Courier is required"),
  service_code: z.string().min(1, "Courier service is required"),
  // Ongkir yang tampil ke pembeli - ditolak (409) kalau hasil hitung ulang berbeda
  expected_cost: z.number().nonnegative().optional(),
});

// POST /shipping/rates: cek ongkir untuk item beli di keranjang
export const shippingRatesSchema = z.object({
  cart_item_ids: z.array(z.string().min(1)).min(1).max(20),
  postal_code: postalCodeSchema,
  buyer_location: buyerLocationSchema.optional(),
});

// POST /shipping/simulate/:id (mode mock): kurir maju ke status berikutnya atau retur
export const simulateShipmentSchema = z.object({
  outcome: z.enum(["next", "return"]).default("next"),
});

// Payload webhook (format agregator simulasi)
export const shippingWebhookSchema = z.object({
  event_id: z.string().min(1).max(100),
  order_id: z.string().min(1),
  tracking_number: z.string().optional(),
  status: z.enum(["picked_up", "in_transit", "delivered", "returned", "cod_remitted"]),
  description: z.string().max(500).optional(),
  occurred_at: z.iso.datetime(),
});

export type CourierChoice = z.infer<typeof courierChoiceSchema>;
export type ShippingRatesInput = z.infer<typeof shippingRatesSchema>;
export type ShippingWebhookPayload = z.infer<typeof shippingWebhookSchema>;
