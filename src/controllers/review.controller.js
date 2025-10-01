import {
  getAllReviews,
  getProductReviews,
  getReviewById,
  createReview,
  updateReview,
  deleteReview,
  getUserReviews,
  getOwnerProductReviews,
} from "../services/review.service.js";
import { response } from "../utils/response.js";

// GET: Get all reviews with filtering and pagination (Admin only)
export const getAllReviewsController = async (req, res) => {
  try {
    const filters = {
      page: req.query.page || 1,
      limit: req.query.limit || 10,
      product_id: req.query.product_id,
      user_id: req.query.user_id,
      min_rating: req.query.min_rating,
      max_rating: req.query.max_rating,
      sort_by: req.query.sort_by || "newest",
    };

    const result = await getAllReviews(filters);

    return response.success(res, result, "Reviews retrieved successfully");
  } catch (error) {
    console.error("Error getting reviews:", error);
    return response.error(res, "Failed to get reviews", 500, error.message);
  }
};

// GET: Get reviews for a specific product (Public)
export const getProductReviewsController = async (req, res) => {
  try {
    const { product_id } = req.params;
    const filters = {
      page: req.query.page || 1,
      limit: req.query.limit || 10,
      min_rating: req.query.min_rating,
      max_rating: req.query.max_rating,
      sort_by: req.query.sort_by || "newest",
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
export const getReviewByIdController = async (req, res) => {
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
export const createReviewController = async (req, res) => {
  try {
    const { product_id, rating, comment } = req.body;

    const userId = req.user.userId;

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
export const updateReviewController = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;
    const userRole = req.user.role;

    // Filter out undefined values
    const updateData = {};
    const allowedFields = ["rating", "comment"];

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
export const deleteReviewController = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;
    const userRole = req.user.role;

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
export const getUserReviewsController = async (req, res) => {
  try {
    const userId = req.user.userId;
    const filters = {
      page: req.query.page || 1,
      limit: req.query.limit || 10,
      sort_by: req.query.sort_by || "newest",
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

// GET: Get reviews for user's products (as owner)
export const getOwnerProductReviewsController = async (req, res) => {
  try {
    const ownerId = req.user.userId;
    const filters = {
      page: req.query.page || 1,
      limit: req.query.limit || 10,
      sort_by: req.query.sort_by || "newest",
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
