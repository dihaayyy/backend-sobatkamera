import type { NextFunction, Request, Response } from "express";
import {
  createRentalSchema,
  updateRentalSchema,
  rentalQuerySchema,
  updateRentalStatusSchema,
  updateDepositStatusSchema,
  updateFulfillmentStatusSchema
} from "../models/rental.model.js";
import { response } from "../utils/response.js";
import { validate } from "./validate.js";

export const validateUpdateFulfillmentStatus = validate(
  updateFulfillmentStatusSchema
);

export const validateCreateRental = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = createRentalSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateUpdateRental = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = updateRentalSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateRentalQuery = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = rentalQuerySchema.safeParse(req.query);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    // req.query read-only di Express 5; controller sudah memberi default sendiri
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateUpdateRentalStatus = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = updateRentalStatusSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateUpdateDepositStatus = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = updateDepositStatusSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};
