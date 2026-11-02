import type { Request, Response } from "express";
import { WILAYAH } from "../data/wilayah.js";
import { geoReverseQuerySchema, geoSearchQuerySchema } from "../models/geo.model.js";
import { reversePlace, searchPlace } from "../services/geo.service.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";

// GET: Daftar provinsi dan kabupaten/kota (data statis, boleh di-cache browser)
export const getWilayahController = (_req: Request, res: Response) => {
  res.setHeader("Cache-Control", "public, max-age=86400");
  return response.success(res, WILAYAH, "Regions retrieved successfully");
};

// GET: Nama tempat -> koordinat (null kalau tidak ditemukan)
export const searchPlaceController = async (req: Request, res: Response) => {
  try {
    const { q } = geoSearchQuerySchema.parse(req.query);
    const place = await searchPlace(q);

    return response.success(res, place, "Place search completed");
  } catch (error) {
    return sendServiceError(res, error, "Failed to search place");
  }
};

// GET: Koordinat -> saran alamat (null kalau tidak ditemukan)
export const reversePlaceController = async (req: Request, res: Response) => {
  try {
    const { lat, lng } = geoReverseQuerySchema.parse(req.query);
    const place = await reversePlace(lat, lng);

    return response.success(res, place, "Reverse geocoding completed");
  } catch (error) {
    return sendServiceError(res, error, "Failed to look up address");
  }
};
