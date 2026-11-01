import { Router } from "express";
import {
  validateLogin,
  validateRegister,
  validateRequestOTP,
  validateVerifyOtp,
} from "../middlewares/auth.js";
import {
  forgotPassword,
  login,
  logout,
  logoutAll,
  register,
  requestOTP,
  resetPasswordController,
  verifyOtp,
} from "../controllers/auth.controller.js";
import { validate } from "../middlewares/validate.js";
import { forgotPasswordSchema, resetPasswordSchema } from "../models/auth.model.js";
import { authenticateToken } from "../middlewares/jwtAuth.js";
import {
  loginEmailLimiter,
  loginIpLimiter,
  registerLimiter,
  requestOtpEmailLimiter,
  requestOtpIpLimiter,
  verifyOtpLimiter,
} from "../middlewares/rateLimit.js";

const router = Router();

// Limiter dipasang sebelum validasi supaya request asal-asalan pun ikut terhitung
router.post("/register", registerLimiter, validateRegister, register);
router.post("/verify-otp", verifyOtpLimiter, validateVerifyOtp, verifyOtp);
router.post(
  "/request-otp",
  requestOtpIpLimiter,
  requestOtpEmailLimiter,
  validateRequestOTP,
  requestOTP
);
router.post("/login", loginIpLimiter, loginEmailLimiter, validateLogin, login);
router.post(
  "/forgot-password",
  requestOtpIpLimiter,
  requestOtpEmailLimiter,
  validate(forgotPasswordSchema),
  forgotPassword
);
router.post(
  "/reset-password",
  verifyOtpLimiter,
  validate(resetPasswordSchema),
  resetPasswordController
);
router.post("/logout", authenticateToken, logout);
router.post("/logout-all", authenticateToken, logoutAll);

export default router;
