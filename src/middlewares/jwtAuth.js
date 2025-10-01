import jwt from "jsonwebtoken";
import { response } from "../utils/response.js";

// Verify JWT token for protected routes
export const authenticateToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return response.error(res, "Unauthorized: No Token Provided", 401);
  }

  try {
    const user = jwt.verify(token, process.env.JWT_SECRET);
    req.user = user; // attach user info to request.
    next();
  } catch (error) {
    return response.error(res, "Unauthorized: Invalid Token", 401);
  }
};

// Check if User is Admin
export const isAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== "ADMIN") {
    return response.error(res, "Forbidden: Admin access is required", 403);
  }
  next();
};
