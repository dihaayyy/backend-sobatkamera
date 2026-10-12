import type { NextFunction, Request, Response } from "express";
import {
  loginSchema,
  registerSchema,
  requestOtpSchema,
  verifyOtpSchema,
} from "../models/auth.model.js";
import { response } from "../utils/response.js";

export const validateRegister = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = registerSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateVerifyOtp = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = verifyOtpSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateLogin = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = loginSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};

export const validateRequestOTP = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = requestOtpSchema.safeParse(req.body);
    if (!validation.success) {
      return response.validation(res, validation.error.format());
    }
    next();
  } catch (error) {
    return response.error(res, "Validation Error", 422, error.message);
  }
};
