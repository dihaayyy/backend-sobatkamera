import { Router } from "express";
import {
  getAllReviewsController,
  getProductReviewsController,
  getReviewByIdController,
  createReviewController,
  updateReviewController,
  deleteReviewController,
  getUserReviewsController,
  getOwnerProductReviewsController,
  getPendingReviewsController
} from "../controllers/review.controller.js";
import {
  validateCreateReview,
  validateUpdateReview,
  validateReviewQuery,
  validateProductReviews
} from "../middlewares/review.js";
import { authenticateToken, isAdmin } from "../middlewares/jwtAuth.js";
import { reviewLimiter } from "../middlewares/rateLimit.js";

const router = Router();

// Public routes
router.get("/product/:product_id", validateProductReviews, getProductReviewsController);

// Protected routes (require authentication)
router.post("/", authenticateToken, reviewLimiter, validateCreateReview, createReviewController);
router.get("/my-reviews", authenticateToken, getUserReviewsController);
router.get("/my-products-reviews", authenticateToken, getOwnerProductReviewsController);
router.get("/pending", authenticateToken, getPendingReviewsController);
router.get("/:id", authenticateToken, getReviewByIdController);
router.put("/:id", authenticateToken, validateUpdateReview, updateReviewController);
router.delete("/:id", authenticateToken, deleteReviewController);

// Admin only routes
router.get("/", authenticateToken, isAdmin, validateReviewQuery, getAllReviewsController);

export default router;