import type { Request, Response } from "express";
import { getMySummary } from "../services/me.service.js";
import { getMyOrderDetail } from "../services/myOrder.service.js";
import { changePassword, getProfile, updateProfile } from "../services/user.service.js";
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

// GET: Profil user yang login
export const getMyProfileController = async (req: Request, res: Response) => {
  try {
    const user = await getProfile(req.user!.userId);

    return response.success(res, user, "Profile retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get profile");
  }
};

// PUT: Ubah nama / nama lengkap
export const updateMyProfileController = async (req: Request, res: Response) => {
  try {
    const { name, fullname } = req.body;
    const user = await updateProfile(req.user!.userId, { name, fullname });

    return response.success(res, user, "Profile updated successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to update profile");
  }
};

// PUT: Ganti password (mengembalikan token baru untuk sesi ini)
export const changeMyPasswordController = async (req: Request, res: Response) => {
  try {
    const { current_password, new_password } = req.body;
    const result = await changePassword(req.user!.userId, current_password, new_password);

    return response.success(res, result, "Password changed, other devices have been logged out");
  } catch (error) {
    return sendServiceError(res, error, "Failed to change password");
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
