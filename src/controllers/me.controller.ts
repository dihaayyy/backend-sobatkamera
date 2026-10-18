import type { Request, Response } from "express";
import { getMySummary } from "../services/me.service.js";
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
