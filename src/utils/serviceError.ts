import type { Response } from "express";
import { AppError, TooManyRequestsError } from "../errors/AppError.js";
import { response } from "./response.js";

// Kirim error dari service: AppError memakai status & pesannya sendiri,
// error lain dianggap 500 dengan pesan fallback
export const sendServiceError = (
  res: Response,
  error: any,
  fallbackMessage: string
) => {
  if (error instanceof AppError) {
    if (error instanceof TooManyRequestsError && error.retryAfterSeconds) {
      res.setHeader("Retry-After", String(error.retryAfterSeconds));
    }
    return response.error(res, error.message, error.statusCode, error.details);
  }
  console.error(`${fallbackMessage}:`, error);
  return response.error(res, fallbackMessage, 500, error.message);
};
