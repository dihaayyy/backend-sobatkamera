import type { Request, Response } from "express";
import { getMySummary } from "../services/me.service.js";
import { getMyOrderDetail } from "../services/myOrder.service.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";

// GET: Ringkasan data navbar milik user yang login
export const getMySummaryController = async (req: Request, res: Response) => {
  try {
    const summary = await getMySummary(req.user!.userId);

    return response.success(res, summary, "Summary retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get summary");
  }
};

// GET: Detail satu pesanan milik user yang login (/me/orders/sewa/:id atau /me/orders/beli/:id)
export const getMyOrderController = async (
  req: Request<{ type: "sewa" | "beli"; id: string }>,
  res: Response
) => {
  try {
    const { type, id } = req.params;
    const order = await getMyOrderDetail(type, id, req.user!.userId);

    return response.success(res, order, "Order retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get order");
  }
};
