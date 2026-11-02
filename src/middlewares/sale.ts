import type { NextFunction, Request, Response } from "express";
import {
  createSaleSchema,
  updateSaleSchema,
  saleQuerySchema,
  updateSaleStatusSchema,
} from "../models/sale.model.js";
import { updateFulfillmentStatusSchema } from "../models/rental.model.js";
import { response } from "../utils/response.js";
import { validate } from "./validate.js";

export const validateUpdateSaleFulfillmentStatus = validate(
  updateFulfillmentStatusSchema
);

export const validateCreateSale = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = createSaleSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateUpdateSale = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = updateSaleSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateSaleQuery = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = saleQuerySchema.safeParse(req.query);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    // req.query read-only di Express 5; controller sudah memberi default sendiri
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateUpdateSaleStatus = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = updateSaleStatusSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};
