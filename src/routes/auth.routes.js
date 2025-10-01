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

const router = Router();

router.post("/register", validateRegister, register);
router.post("/verify-otp", validateVerifyOtp, verifyOtp);
router.post("/request-otp", validateRequestOTP, requestOTP);
router.post("/login", validateLogin, login);

export default router;
