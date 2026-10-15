import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { response } from "../utils/response.js";
import type { AuthUser } from "../types/express.js";

// Verify JWT token for protected routes
export const authenticateToken = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return response.error(res, "Unauthorized: No Token Provided", 401);
  }

  try {
    const user = jwt.verify(token, process.env.JWT_SECRET as string);
    req.user = user as AuthUser; // attach user info to request.
    next();
  } catch (error) {
    return response.error(res, "Unauthorized: Invalid Token", 401);
  }
};

// Attach user info if a valid token is present, otherwise continue as guest
export const optionalAuth = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(" ")[1];

  if (token) {
    try {
      const user = jwt.verify(token, process.env.JWT_SECRET as string);
      req.user = user as AuthUser;
    } catch (error) {
      // Invalid token: treat as guest
    }
  }
  next();
};

// Check if User is Admin
export const isAdmin = (req: Request, res: Response, next: NextFunction) => {
  if (!req.user || req.user.role !== "ADMIN") {
    return response.error(res, "Forbidden: Admin access is required", 403);
  }
  next();
};
