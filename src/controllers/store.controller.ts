import type { Request, Response } from "express";
import { createStoreSchema, updateStoreSchema } from "../models/store.model.js";
import {
  activateStore,
  getMyStore,
  getPublicStore,
  updateMyStore,
} from "../services/store.service.js";
import { parseBuyerLocation } from "../utils/geo.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";

// GET /stores/:slug: profil toko publik
export const getPublicStoreController = async (req: Request, res: Response) => {
  try {
    const store = await getPublicStore(String(req.params.slug), parseBuyerLocation(req.query));

    return response.success(res, store, "Store retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get store");
  }
};

// GET: Toko milik user yang login (null jika belum diaktifkan)
export const getMyStoreController = async (req: Request, res: Response) => {
  try {
    const store = await getMyStore(req.user!.userId);

    return response.success(res, store, "Store retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get store");
  }
};

// POST: Aktifkan toko
export const activateStoreController = async (req: Request, res: Response) => {
  try {
    // Body sudah lolos validasi; parse ulang untuk mendapat nilai yang sudah di-trim
    const data = createStoreSchema.parse(req.body);
    const store = await activateStore(req.user!.userId, data);

    return response.success(res, store, "Store activated successfully", 201);
  } catch (error) {
    return sendServiceError(res, error, "Failed to activate store");
  }
};

// PUT: Ubah data toko
export const updateMyStoreController = async (req: Request, res: Response) => {
  try {
    const data = updateStoreSchema.parse(req.body);
    const store = await updateMyStore(req.user!.userId, data);

    return response.success(res, store, "Store updated successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to update store");
  }
};
