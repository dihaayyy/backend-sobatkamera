import type { Request, Response } from "express";
import { SHIPPING_SIGNATURE_HEADER, isMockShipping, SHIPPING_PROVIDER_NAME } from "../config/shipping.js";
import { AppError } from "../errors/AppError.js";
import { shippingRatesSchema, simulateShipmentSchema } from "../models/shipping.model.js";
import {
  getShipmentTracking,
  getShippingRates,
  handleShippingWebhook,
  simulateShipmentEvent,
} from "../services/shipping.service.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";

// GET /shipping/config: provider aktif (frontend menampilkan tombol simulasi di mode mock)
export const getShippingConfigController = (_req: Request, res: Response) =>
  response.success(
    res,
    { provider: SHIPPING_PROVIDER_NAME, simulation: isMockShipping() },
    "Shipping configuration retrieved"
  );

// POST /shipping/rates: pilihan kurir + ongkir per toko untuk item beli di keranjang
export const getShippingRatesController = async (req: Request, res: Response) => {
  try {
    const rates = await getShippingRates(shippingRatesSchema.parse(req.body), req.user!.userId);
    return response.success(res, rates, "Shipping rates retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get shipping rates");
  }
};

// GET /shipping/shipments/:id: status & riwayat paket (pembeli, toko, admin)
export const getShipmentController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const shipment = await getShipmentTracking(req.params.id, req.user!);
    return response.success(res, shipment, "Shipment retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get shipment");
  }
};

// POST /shipping/shipments/:id/simulate (mode mock): kurir palsu memperbarui status paket
export const simulateShipmentController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { outcome } = simulateShipmentSchema.parse(req.body ?? {});
    const shipment = await simulateShipmentEvent(req.params.id, outcome, req.user!);
    return response.success(res, shipment, "Courier update simulated");
  } catch (error) {
    return sendServiceError(res, error, "Failed to simulate courier update");
  }
};

// POST /shipping/webhook: dipanggil agregator, bukan browser
export const shippingWebhookController = async (req: Request, res: Response) => {
  try {
    const result = await handleShippingWebhook(req.rawBody, req.header(SHIPPING_SIGNATURE_HEADER));
    return response.success(res, result, "OK");
  } catch (error) {
    if (error instanceof AppError && (error.statusCode === 401 || error.statusCode === 400)) {
      return response.error(res, error.message, error.statusCode);
    }
    console.error("Shipping webhook failed:", error);
    return response.error(res, "Webhook processing failed", 503);
  }
};
