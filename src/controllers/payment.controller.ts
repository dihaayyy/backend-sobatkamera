import type { Request, Response } from "express";
import { AppError } from "../errors/AppError.js";
import type { PayOrderInput } from "../models/payment.model.js";
import {
  getPaymentForBuyer,
  handleXenditWebhook,
  payOrder,
} from "../services/payment.service.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";

// GET /payments/:id: status tagihan (sekalian dicek ulang ke Xendit)
export const getPaymentController = async (req: Request, res: Response) => {
  try {
    const payment = await getPaymentForBuyer(String(req.params.id), req.user!.userId);

    return response.success(res, payment, "Payment retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get payment");
  }
};

// POST /payments/pay -> { payment_id, invoice_url } untuk diarahkan ke halaman Xendit
export const payOrderController = async (req: Request, res: Response) => {
  try {
    const { type, order_id } = req.body as PayOrderInput;
    const payment = await payOrder(type, order_id, req.user!.userId);

    return response.success(res, payment, "Payment is ready");
  } catch (error) {
    return sendServiceError(res, error, "Failed to start payment");
  }
};

// POST /payments/xendit/webhook: dipanggil server Xendit, bukan browser
export const xenditWebhookController = async (req: Request, res: Response) => {
  try {
    await handleXenditWebhook(req.body, req.header("x-callback-token"));

    return response.success(res, null, "OK");
  } catch (error) {
    // Selain token salah (401), balas 5xx supaya Xendit mengirim ulang webhook-nya nanti
    if (error instanceof AppError && error.statusCode === 401) {
      return response.error(res, error.message, 401);
    }
    console.error("Xendit webhook failed:", error);
    return response.error(res, "Webhook processing failed", 503);
  }
};
