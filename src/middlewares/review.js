import {
  createReviewSchema,
  updateReviewSchema,
  reviewQuerySchema,
  productReviewsSchema,
} from "../models/review.model.js";
import { response } from "../utils/response.js";

export const validateCreateReview = (req, res, next) => {
  try {
    const validation = createReviewSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateUpdateReview = (req, res, next) => {
  try {
    const validation = updateReviewSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateReviewQuery = (req, res, next) => {
  try {
    const validation = reviewQuerySchema.safeParse(req.query);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    req.query = validation.data;
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateProductReviews = (req, res, next) => {
  try {
    const validation = productReviewsSchema.safeParse(req.params);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};
