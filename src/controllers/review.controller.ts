import type { Request, Response } from "express";
import type { QueryParams } from "../types/express.js";
import {
  getAllReviews,
  getProductReviews,
  getReviewById,
  createReview,
  updateReview,
  deleteReview,
  getUserReviews,
  getOwnerProductReviews,
  getPendingReviews,
} from "../services/review.service.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";
import type { UpdateReviewInput } from "../models/review.model.js";

// GET: Get all reviews with filtering and pagination (Admin only)
export const getAllReviewsController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      product_id: query.product_id,
      user_id: query.user_id,
      min_rating: query.min_rating,
      max_rating: query.max_rating,
      sort_by: query.sort_by || "newest",
    };

    const result = await getAllReviews(filters);

    return response.success(res, result, "Reviews retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get reviews");
  }
};

// GET: Get reviews for a specific product (Public)
export const getProductReviewsController = async (req: Request<{ product_id: string }>, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const { product_id } = req.params;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      min_rating: query.min_rating,
      max_rating: query.max_rating,
      sort_by: query.sort_by || "newest",
    };

    const result = await getProductReviews(product_id, filters);

    return response.success(
      res,
      result,
      "Product reviews retrieved successfully"
    );
  } catch (error) {
    return sendServiceError(res, error, "Failed to get product reviews");
  }
};

// GET: Get review by ID
export const getReviewByIdController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const review = await getReviewById(id);

    return response.success(res, review, "Review retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get review");
  }
};

// POST: Create new review
export const createReviewController = async (req: Request, res: Response) => {
  try {
    const { product_id, rating, comment } = req.body;

    const userId = req.user!.userId;

    const reviewData = {
      product_id,
      rating: parseInt(rating),
      comment,
    };

    const review = await createReview(reviewData, userId);

    return response.success(res, review, "Review created successfully", 201);
  } catch (error) {
    return sendServiceError(res, error, "Failed to create review");
  }
};

// PUT: Update review
export const updateReviewController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Filter out undefined values
    const updateData: UpdateReviewInput = {};
    const allowedFields = ["rating", "comment"] as const;

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        if (field === "rating") {
          updateData[field] = parseInt(req.body[field]);
        } else {
          updateData[field] = req.body[field];
        }
      }
    });

    const review = await updateReview(id, updateData, userId, userRole);

    return response.success(res, review, "Review updated successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to update review");
  }
};

// DELETE: Delete review
export const deleteReviewController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    await deleteReview(id, userId, userRole);

    return response.success(res, null, "Review deleted successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to delete review");
  }
};

// GET: Get user's reviews
export const getUserReviewsController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const userId = req.user!.userId;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      sort_by: query.sort_by || "newest",
    };

    const result = await getUserReviews(userId, filters);

    return response.success(res, result, "User reviews retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get user reviews");
  }
};

// GET: Get completed transactions the user has not reviewed yet
export const getPendingReviewsController = async (req: Request, res: Response) => {
  try {
    const result = await getPendingReviews(req.user!.userId);

    return response.success(
      res,
      result,
      "Pending reviews retrieved successfully"
    );
  } catch (error) {
    return sendServiceError(res, error, "Failed to get pending reviews");
  }
};

// GET: Get reviews for user's products (as owner)
export const getOwnerProductReviewsController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const ownerId = req.user!.userId;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      sort_by: query.sort_by || "newest",
    };

    const result = await getOwnerProductReviews(ownerId, filters);

    return response.success(
      res,
      result,
      "Owner product reviews retrieved successfully"
    );
  } catch (error) {
    return sendServiceError(res, error, "Failed to get owner product reviews");
  }
};
