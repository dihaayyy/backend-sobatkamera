import type { NextFunction, Request, Response } from "express";
import { isProduction } from "../config/security.js";
import { response } from "../utils/response.js";

// Penangkap error terakhir: AppError dari service, error parsing body dari Express
// (JSON rusak = 400, body terlalu besar = 413), dan error tak terduga (500).
export const errorHandler = (
  err: Error & { statusCode?: number; status?: number },
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const statusCode = err.statusCode || err.status || 500;

  if (statusCode >= 500) {
    console.error(err.stack);
  }

  // Pesan error 4xx aman ditampilkan; pesan error 500 disembunyikan di production
  const message =
    statusCode >= 500 && isProduction
      ? "Internal Server Error"
      : err.message || "Internal Server Error";

  return response.error(res, message, statusCode);
};

export const notFoundHandler = (req: Request, res: Response) => {
  return response.error(res, `Route ${req.originalUrl} not found`, 404);
};
