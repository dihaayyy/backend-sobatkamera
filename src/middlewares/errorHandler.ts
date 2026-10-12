import type { NextFunction, Request, Response } from "express";
import { response } from "../utils/response.js";

export const errorHandler = (
  err: Error & { statusCode?: number },
  req: Request,
  res: Response,
  next: NextFunction
) => {
  console.error(err.stack);
  const statusCode = err.statusCode || 500;
  return response.error(
    res,
    err.message || "Internal Server Error",
    statusCode
  );
};

export const notFoundHandler = (req: Request, res: Response) => {
  return response.error(res, `Route ${req.originalUrl} not found`, 404);
};
