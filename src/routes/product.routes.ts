import { Router } from "express";
import {
  getAllProductsController,
  getProductByIdController,
  createProductController,
  updateProductController,
  deleteProductController,
  getMyProductsController,
  updateProductStatusController,
} from "../controllers/product.controller.js";
import {
  validateCreateProduct,
  validateUpdateProduct,
  validateProductQuery,
  validateUpdateProductStatus,
} from "../middlewares/product.js";
import {
  authenticateToken,
  isAdmin,
  optionalAuth,
} from "../middlewares/jwtAuth.js";

const router = Router();

// Public routes (only published products, unless admin)
router.get("/", optionalAuth, validateProductQuery, getAllProductsController);

// Protected routes (require authentication)
router.post(
  "/",
  authenticateToken,
  validateCreateProduct,
  createProductController
);
router.get("/user/my-products", authenticateToken, getMyProductsController); // ← MOVED UP

// Admin only routes - SPECIFIC ROUTES FIRST
router.put(
  "/:id/status",
  authenticateToken,
  isAdmin,
  validateUpdateProductStatus,
  updateProductStatusController
);


router.get("/:id", optionalAuth, getProductByIdController);
router.put(
  "/:id",
  authenticateToken,
  validateUpdateProduct,
  updateProductController
);
router.delete("/:id", authenticateToken, deleteProductController);

export default router;
