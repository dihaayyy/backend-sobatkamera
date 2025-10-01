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
import { authenticateToken, isAdmin } from "../middlewares/jwtAuth.js";

const router = Router();

// Public routes
router.get("/", validateProductQuery, getAllProductsController);
router.get("/:id", getProductByIdController);

// Protected routes (require authentication)
router.post(
  "/",
  authenticateToken,
  validateCreateProduct,
  createProductController
);
router.get("/user/my-products", authenticateToken, getMyProductsController);
router.put(
  "/:id",
  authenticateToken,
  validateUpdateProduct,
  updateProductController
);
router.delete("/:id", authenticateToken, deleteProductController);

// Admin only routes
router.put(
  "/:id/status",
  authenticateToken,
  isAdmin,
  validateUpdateProductStatus,
  updateProductStatusController
);

export default router;
