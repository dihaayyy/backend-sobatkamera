import type { Request, Response } from "express";
import {
  createOtp,
  verifyOtp as verifyOtpService,
} from "../services/otp.service.js";
import {
  loginUser,
  logoutAllDevices,
  logoutUser,
  registerUser,
  requestPasswordReset,
  resetPassword,
  verifyUserOtp,
} from "../services/auth.service.js";
import { getBearerToken } from "../middlewares/jwtAuth.js";
import { TooManyRequestsError } from "../errors/AppError.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";

// Register user and Send OTP
export const register = async (req: Request, res: Response) => {
  try {
    const { name, email, password } = req.body;

    // Register user (will be Unverified)
    const user = await registerUser({ name, email, password });

    // Generate and send OTP (masih cooldown = OTP sebelumnya masih berlaku)
    let otpSent = true;
    try {
      await createOtp(email);
    } catch (error) {
      if (!(error instanceof TooManyRequestsError)) throw error;
      otpSent = false;
    }

    return response.success(
      res,
      {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        role: user.role,
        is_verified: user.is_verified,
        otp_sent: otpSent,
      },
      "OTP sent to your email",
      201
    );
  } catch (error) {
    return sendServiceError(res, error, "Failed to register user");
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
    const verifiedUser = await verifyUserOtp(email);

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
    return sendServiceError(res, error, "Failed to verify OTP");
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
    return sendServiceError(res, error, "Failed to send OTP");
  }
};

// Lupa password: jawaban selalu sama, terdaftar atau tidak
export const forgotPassword = async (req: Request, res: Response) => {
  try {
    await requestPasswordReset(req.body.email);

    return response.success(
      res,
      null,
      "If the email is registered, a reset code has been sent"
    );
  } catch (error) {
    return sendServiceError(res, error, "Failed to send reset code");
  }
};

export const resetPasswordController = async (req: Request, res: Response) => {
  try {
    const { email, otp, new_password } = req.body;
    await resetPassword(email, otp, new_password);

    return response.success(res, null, "Password has been reset, please log in again");
  } catch (error) {
    return sendServiceError(res, error, "Failed to reset password");
  }
};

export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    const result = await loginUser(email, password);

    return response.success(res, result, "Login Successful");
  } catch (error) {
    return sendServiceError(res, error, "Failed to login");
  }
};

// Logout: token yang dipakai request ini tidak bisa dipakai lagi
export const logout = async (req: Request, res: Response) => {
  try {
    await logoutUser(getBearerToken(req)!); // sudah dicek authenticateToken

    return response.success(res, null, "Logout successful");
  } catch (error) {
    return sendServiceError(res, error, "Failed to logout");
  }
};

// Logout dari semua perangkat
export const logoutAll = async (req: Request, res: Response) => {
  try {
    await logoutAllDevices(req.user!.userId);

    return response.success(res, null, "Logged out from all devices");
  } catch (error) {
    return sendServiceError(res, error, "Failed to logout from all devices");
  }
};
