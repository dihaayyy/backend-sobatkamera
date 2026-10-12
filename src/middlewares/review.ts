import type { NextFunction, Request, Response } from "express";
import {
  createReviewSchema,
  updateReviewSchema,
  reviewQuerySchema,
  productReviewsSchema,
} from "../models/review.model.js";
import { response } from "../utils/response.js";

export const validateCreateReview = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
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

export const validateUpdateReview = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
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

export const validateReviewQuery = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = reviewQuerySchema.safeParse(req.query);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    // req.query read-only di Express 5; controller sudah memberi default sendiri
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateProductReviews = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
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
