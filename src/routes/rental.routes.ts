import { Router } from "express";
import {
  getAllRentalsController,
  getRentalByIdController,
  createRentalController,
  updateRentalController,
  cancelRentalController,
  getUserRentalsController,
  getOwnerRentalsController,
  updateRentalStatusController,
  updateDepositStatusController,
  updateRentalFulfillmentStatusController,
  markRentalAsPaidController
} from "../controllers/rental.controller.js";
import {
  validateCreateRental,
  validateUpdateRental,
  validateRentalQuery,
  validateUpdateRentalStatus,
  validateUpdateDepositStatus,
  validateUpdateFulfillmentStatus
} from "../middlewares/rental.js";
import { authenticateToken, isAdmin } from "../middlewares/jwtAuth.js";

const router = Router();

// Protected routes (require authentication)
router.post("/", authenticateToken, validateCreateRental, createRentalController);
router.get("/my-rentals", authenticateToken, getUserRentalsController);
router.get("/my-products-rentals", authenticateToken, getOwnerRentalsController);
router.get("/:id", authenticateToken, getRentalByIdController);
router.put("/:id", authenticateToken, validateUpdateRental, updateRentalController);
router.delete("/:id", authenticateToken, cancelRentalController);

// Owner/Admin routes
router.put("/:id/status", authenticateToken, validateUpdateRentalStatus, updateRentalStatusController);
router.put("/:id/deposit-status", authenticateToken, validateUpdateDepositStatus, updateDepositStatusController);
router.put("/:id/fulfillment-status", authenticateToken, validateUpdateFulfillmentStatus, updateRentalFulfillmentStatusController);
router.put("/:id/payment", authenticateToken, markRentalAsPaidController);

// Admin only routes
router.get("/", authenticateToken, isAdmin, validateRentalQuery, getAllRentalsController);

export default router;