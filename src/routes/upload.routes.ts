import { Router } from "express";
import { uploadProductImageController } from "../controllers/upload.controller.js";
import { authenticateToken } from "../middlewares/jwtAuth.js";
import { uploadLimiter } from "../middlewares/rateLimit.js";
import { singleImage } from "../middlewares/upload.js";

const router = Router();

// Rate limit dicek sebelum Multer membaca file.
router.post(
  "/product-image",
  authenticateToken,
  uploadLimiter,
  singleImage("image"),
  uploadProductImageController
);

export default router;
