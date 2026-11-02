import { Router } from "express";
import {
  getAllSalesController,
  getSaleByIdController,
  createSaleController,
  updateSaleController,
  cancelSaleController,
  getUserSalesController,
  getOwnerSalesController,
  updateSaleStatusController,
  updateSaleFulfillmentStatusController,
  markSaleAsPaidController,
} from "../controllers/sale.controller.js";
import {
  validateCreateSale,
  validateUpdateSale,
  validateSaleQuery,
  validateUpdateSaleStatus,
  validateUpdateSaleFulfillmentStatus,
} from "../middlewares/sale.js";
import { authenticateToken, isAdmin } from "../middlewares/jwtAuth.js";

const router = Router();

// Protected routes (require authentication)
router.post("/", authenticateToken, validateCreateSale, createSaleController);
router.get("/my-purchases", authenticateToken, getUserSalesController);
router.get("/my-products-sales", authenticateToken, getOwnerSalesController);
router.get("/:id", authenticateToken, getSaleByIdController);
router.put("/:id", authenticateToken, validateUpdateSale, updateSaleController);
router.delete("/:id", authenticateToken, cancelSaleController);

// Owner/Admin routes
router.put(
  "/:id/status",
  authenticateToken,
  validateUpdateSaleStatus,
  updateSaleStatusController
);
router.put(
  "/:id/fulfillment-status",
  authenticateToken,
  validateUpdateSaleFulfillmentStatus,
  updateSaleFulfillmentStatusController
);
router.put("/:id/payment", authenticateToken, markSaleAsPaidController);

// Admin only routes
router.get(
  "/",
  authenticateToken,
  isAdmin,
  validateSaleQuery,
  getAllSalesController
);

export default router;
