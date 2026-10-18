import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { response } from "../utils/response.js";
import { verifyAccessToken } from "../config/jwt.js";
import { isTokenRevoked } from "../services/tokenRevocation.service.js";
import type { AuthUser } from "../types/express.js";

// Token dari header "Authorization: Bearer <token>"
export const getBearerToken = (req: Request) =>
  req.headers.authorization?.split(" ")[1];

// Cek tanda tangan & masa berlaku (JWT), lalu apakah token sudah dicabut (logout)
const resolveUser = async (token: string): Promise<AuthUser | null> => {
  try {
    const payload = verifyAccessToken(token);
    if (await isTokenRevoked(token, payload)) return null;
    return { userId: payload.userId, email: payload.email, role: payload.role };
  } catch (error) {
    return null;
  }
};

// Verify JWT token for protected routes
export const authenticateToken = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const token = getBearerToken(req);

  if (!token) {
    return response.error(res, "Unauthorized: No Token Provided", 401);
  }

  const user = await resolveUser(token);
  if (!user) {
    return response.error(res, "Unauthorized: Invalid Token", 401);
  }

  req.user = user; // attach user info to request.
  next();
};

// Attach user info if a valid token is present, otherwise continue as guest
export const optionalAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const token = getBearerToken(req);

  if (token) {
    // Token tidak valid/dicabut: lanjut sebagai tamu
    req.user = (await resolveUser(token)) ?? undefined;
  }
  next();
};

// Hanya role tertentu yang boleh lanjut. Dipasang setelah authenticateToken.
export const requireRole =
  (...roles: Role[]) =>
  (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return response.error(
        res,
        `Forbidden: ${roles.join(" or ")} access is required`,
        403
      );
    }
    next();
  };

// Check if User is Admin
export const isAdmin = requireRole("ADMIN");
