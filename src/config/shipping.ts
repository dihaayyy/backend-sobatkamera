import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Coordinates } from "../utils/geo.js";
import { mockShippingProvider } from "../services/shippingProvider.mock.js";

// Agregator pengiriman (cek ongkir, buat order kurir, webhook status).

export type ShippingPlace = {
  postalCode?: string | null;
  coords?: Coordinates | null;
};

export type ShippingRate = {
  courier_code: string;
  courier_name: string;
  service_code: string;
  service_name: string;
  price: number;
  etd: string; // estimasi, mis. "2-3 hari"
  cod: boolean; // kurir mendukung bayar di tempat ke kurir untuk rute ini
};

export type CreateShipmentInput = {
  shipmentId: string; // id internal, dikirim sebagai referensi
  courierCode: string;
  serviceCode: string;
  origin: ShippingPlace;
  destination: ShippingPlace & { address: string };
  weightGram: number;
  codAmount: number | null;
};

export type ShippingProvider = {
  name: string;
  getRates(input: {
    origin: ShippingPlace;
    destination: ShippingPlace;
    weightGram: number;
  }): Promise<ShippingRate[]>;
  createShipment(input: CreateShipmentInput): Promise<{
    providerOrderId: string;
    trackingNumber: string;
  }>;
  cancelShipment(providerOrderId: string): Promise<void>;
};

const providers: Record<string, ShippingProvider> = {
  mock: mockShippingProvider,
};

export const SHIPPING_PROVIDER_NAME = process.env.SHIPPING_PROVIDER || "mock";

export const getShippingProvider = (name = SHIPPING_PROVIDER_NAME) => {
  const provider = providers[name];
  if (!provider) throw new Error(`Unknown SHIPPING_PROVIDER "${name}"`);
  return provider;
};

export const isMockShipping = () => SHIPPING_PROVIDER_NAME === "mock";

let webhookSecret = process.env.SHIPPING_WEBHOOK_SECRET || null;
if (!webhookSecret && isMockShipping()) {
  webhookSecret = randomBytes(32).toString("hex");
}

export const SHIPPING_SIGNATURE_HEADER = "x-shipping-signature";

export const signWebhookBody = (rawBody: string | Buffer) => {
  if (!webhookSecret) throw new Error("SHIPPING_WEBHOOK_SECRET is not configured");
  return createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
};

export const isValidWebhookSignature = (
  rawBody: string | Buffer | undefined,
  signature: string | undefined
) => {
  if (!webhookSecret || !rawBody || !signature) return false;
  const expected = Buffer.from(signWebhookBody(rawBody));
  const received = Buffer.from(signature.trim().toLowerCase());
  return expected.length === received.length && timingSafeEqual(expected, received);
};
