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
    console.error("Error getting reviews:", error);
    return response.error(res, "Failed to get reviews", 500, error.message);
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
    console.error("Error getting product reviews:", error);
    return response.error(
      res,
      "Failed to get product reviews",
      500,
      error.message
    );
  }
};

// GET: Get review by ID
export const getReviewByIdController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const review = await getReviewById(id);

    return response.success(res, review, "Review retrieved successfully");
  } catch (error) {
    if (error.message === "Review not found") {
      return response.error(res, error.message, 404);
    }
    console.error("Error getting review:", error);
    return response.error(res, "Failed to get review", 500, error.message);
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
    if (error.message === "Product not found") {
      return response.error(res, error.message, 404);
    }
    if (
      error.message === "You cannot review your own product" ||
      error.message === "You have already reviewed this product" ||
      error.message ===
        "You can only review products you have purchased or rented"
    ) {
      return response.error(res, error.message, 400);
    }
    console.error("Error creating review:", error);
    return response.error(res, "Failed to create review", 500, error.message);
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
    if (error.message === "Review not found") {
      return response.error(res, error.message, 404);
    }
    if (error.message === "Unauthorized to update this review") {
      return response.error(res, error.message, 403);
    }
    console.error("Error updating review:", error);
    return response.error(res, "Failed to update review", 500, error.message);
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
    if (error.message === "Review not found") {
      return response.error(res, error.message, 404);
    }
    if (error.message === "Unauthorized to delete this review") {
      return response.error(res, error.message, 403);
    }
    console.error("Error deleting review:", error);
    return response.error(res, "Failed to delete review", 500, error.message);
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
    console.error("Error getting user reviews:", error);
    return response.error(
      res,
      "Failed to get user reviews",
      500,
      error.message
    );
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
    console.error("Error getting pending reviews:", error);
    return response.error(
      res,
      "Failed to get pending reviews",
      500,
      error.message
    );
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
    console.error("Error getting owner product reviews:", error);
    return response.error(
      res,
      "Failed to get owner product reviews",
      500,
      error.message
    );
  }
};
