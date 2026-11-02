import { Router } from "express";
import {
  getWilayahController,
  reversePlaceController,
  searchPlaceController,
} from "../controllers/geo.controller.js";
import { validate } from "../middlewares/validate.js";
import { geoReverseQuerySchema, geoSearchQuerySchema } from "../models/geo.model.js";
import { authenticateToken } from "../middlewares/jwtAuth.js";
import { geocodeLimiter } from "../middlewares/rateLimit.js";

const router = Router();

// Public: dipakai dropdown lokasi (form toko & filter katalog)
router.get("/wilayah", getWilayahController);

// Geocoding hanya untuk user yang login (dipakai saat penjual menandai lokasi toko),
// supaya endpoint ini tidak dipakai orang lain sebagai proxy Nominatim gratis
router.get(
  "/search",
  authenticateToken,
  geocodeLimiter,
  validate(geoSearchQuerySchema, "query"),
  searchPlaceController
);
router.get(
  "/reverse",
  authenticateToken,
  geocodeLimiter,
  validate(geoReverseQuerySchema, "query"),
  reversePlaceController
);

export default router;
