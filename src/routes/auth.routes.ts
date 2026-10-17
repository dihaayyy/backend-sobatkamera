import { Router } from "express";
import {
  validateLogin,
  validateRegister,
  validateRequestOTP,
  validateVerifyOtp,
} from "../middlewares/auth.js";
import {
  login,
  register,
  requestOTP,
  verifyOtp,
} from "../controllers/auth.controller.js";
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

export default router;
