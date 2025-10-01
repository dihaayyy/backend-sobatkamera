import {
  createSaleSchema,
  updateSaleSchema,
  saleQuerySchema,
  updateSaleStatusSchema,
} from "../models/sale.model.js";
import { response } from "../utils/response.js";

export const validateCreateSale = (req, res, next) => {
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

export const validateUpdateSale = (req, res, next) => {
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

export const validateSaleQuery = (req, res, next) => {
  try {
    const validation = saleQuerySchema.safeParse(req.query);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    req.query = validation.data;
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateUpdateSaleStatus = (req, res, next) => {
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
