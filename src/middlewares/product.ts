import type { NextFunction, Request, Response } from "express";
import {
  createProductSchema,
  updateProductSchema,
  productQuerySchema,
} from "../models/product.model.js";
import { response } from "../utils/response.js";
import { z } from "zod";

export const validateCreateProduct = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = createProductSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateUpdateProduct = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = updateProductSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateProductQuery = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = productQuerySchema.safeParse(req.query);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateUpdateProductStatus = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const statusSchema = z.object({
      status: z.enum(["pending_verification", "published"], {
        error: () => "Status must be 'pending_verification' or 'published'",
      }),
    });

    const validation = statusSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};
