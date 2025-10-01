import {
  createRentalSchema,
  updateRentalSchema,
  rentalQuerySchema,
  updateRentalStatusSchema,
  updateDepositStatusSchema
} from "../models/rental.model.js";
import { response } from "../utils/response.js";

export const validateCreateRental = (req, res, next) => {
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

export const validateUpdateRental = (req, res, next) => {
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

export const validateRentalQuery = (req, res, next) => {
  try {
    const validation = rentalQuerySchema.safeParse(req.query);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    req.query = validation.data;
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateUpdateRentalStatus = (req, res, next) => {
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

export const validateUpdateDepositStatus = (req, res, next) => {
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