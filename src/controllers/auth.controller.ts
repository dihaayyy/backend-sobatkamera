import type { Request, Response } from "express";
import prisma from "../config/prisma.js";
import bcrypt from "bcrypt";
import {
  createOtp,
  verifyOtp as verifyOtpService,
} from "../services/otp.service.js";
import {
  loginUser,
  registerUser,
  verifyUserOtp,
} from "../services/auth.service.js";
import { response } from "../utils/response.js";

// Register user and Send OTP
export const register = async (req: Request, res: Response) => {
  try {
    const { name, email, password } = req.body;

    // Register user (will be Unverified)
    const user = await registerUser({ name, email, password });

    // Generate and send OTP
    await createOtp(email);

    return response.success(
      res,
      {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        role: user.role,
        is_verified: user.is_verified,
        otp_sent: true,
      },
      "OTP sent to your email",
      201
    );
  } catch (error) {
    // if email already registered
    if (error.message === "Email already registered") {
      return response.error(res, error.message, 400);
    }
    return response.error(res, "Failed to register user", 500, error.message);
  }
};

// Verify OTP
export const verifyOtp = async (req: Request, res: Response) => {
  try {
    const { email, otp } = req.body;

    // Verify if OTP is Valid or Not
    const isOtpValid = await verifyOtpService(email, otp);

    if (!isOtpValid) {
      return response.error(res, "Invalid or Expired OTP", 400);
    }

    // Update user verification status
    const verifiedUser = await verifyUserOtp(email, otp);

    return response.success(
      res,
      {
        user_id: verifiedUser.user_id,
        name: verifiedUser.name,
        email: verifiedUser.email,
        role: verifiedUser.role,
        is_verified: verifiedUser.is_verified,
      },
      "OTP verified successfully"
    );
  } catch (error) {
    if (error.message === "User not found") {
      return response.error(res, error.message, 404);
    }
    if (error.message === "User already verified") {
      return response.error(res, error.message, 400);
    }
    return response.error(res, "Failed to verify OTP", 500, error.message);
  }
};

// Request OTP if user want to resend
export const requestOTP = async (req: Request, res: Response) => {
  try {
    const { email } = req.body;

    // Generate and Send OTP
    await createOtp(email);

    return response.success(
      res,
      { email },
      "OTP has been sent to your email",
      200
    );
  } catch (error) {
    return response.error(res, "Failed to send OTP", 500, error.message);
  }
};

export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    const result = await loginUser(email, password);

    return response.success(res, result, "Login Successful");
  } catch (error) {
    if (
      error.message === "User not found" ||
      error.message === "Invalid password"
    ) {
      return response.error(res, "Invalid email or password", 401);
    }
    if (error.message === "Please verify your email first") {
      return response.error(res, error.message, 401);
    }
    return response.error(res, "Failed to login", 500, error.message);
  }
};
