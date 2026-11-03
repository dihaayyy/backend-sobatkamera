import bcrypt from "bcrypt";
import prisma from "../config/prisma.js";
import { signAccessToken, verifyAccessToken } from "../config/jwt.js";
import {
  revokeAllUserTokens,
  revokeToken,
} from "./tokenRevocation.service.js";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
} from "../errors/AppError.js";
import { createOtp, verifyOtp } from "./otp.service.js";
import type { RegisterInput } from "../models/auth.model.js";

// User-related database operations
const findUserByEmail = async (email: string) => {
  return await prisma.user.findUnique({
    where: { email },
  });
};

const createUser = async (userData: RegisterInput) => {
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(userData.password, salt);

  return await prisma.user.create({
    data: {
      ...userData,
      password: hashedPassword,
      is_verified: false,
    },
  });
};

const updateUnverifiedUser = async (userId: string, userData: RegisterInput) => {
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(userData.password, salt);

  return await prisma.user.update({
    where: { user_id: userId },
    data: { name: userData.name, password: hashedPassword },
  });
};

const validatePassword = async (
  plainPassword: string,
  hashedPassword: string
) => {
  return await bcrypt.compare(plainPassword, hashedPassword);
};

// This is Auth Services
export const registerUser = async (userData: RegisterInput) => {
  // Check if user's email is already registered
  const existingUserByEmail = await findUserByEmail(userData.email);
  if (existingUserByEmail?.is_verified) {
    throw new BadRequestError("Email is already registered");
  }

  // Belum diverifikasi (mis. OTP gagal terkirim sebelumnya): lanjutkan ke verifikasi
  const user = existingUserByEmail
    ? await updateUnverifiedUser(existingUserByEmail.user_id, userData)
    : await createUser(userData);

  // Return user without password for user safety
  const { password, ...userWithoutPassword } = user;
  return userWithoutPassword;
};

export const verifyUserOtp = async (email: string) => {
  // Find user by Email
  const user = await findUserByEmail(email);
  if (!user) {
    throw new NotFoundError("User not found");
  }

  if (user.is_verified) {
    throw new BadRequestError("User is already verified");
  }

  // Update user verification status
  const updatedUser = await prisma.user.update({
    where: { email },
    data: { is_verified: true },
  });

  // Return user without password for safety
  const { password, ...userWithoutPassword } = updatedUser;
  return userWithoutPassword;
};

export const loginUser = async (email: string, password: string) => {
  // Find user (pesan sama untuk email & password salah agar email tidak bisa ditebak)
  const user = await findUserByEmail(email);
  if (!user) {
    throw new UnauthorizedError("Invalid email or password");
  }

  // Validating the Password
  const isPasswordValid = await validatePassword(password, user.password);
  if (!isPasswordValid) {
    throw new UnauthorizedError("Invalid email or password");
  }

  // Belum verifikasi -> kirim OTP baru
  if (!user.is_verified) {
    let otpSent = true;
    try {
      await createOtp(email);
    } catch (error) {
      if (!(error instanceof TooManyRequestsError)) throw error;
      otpSent = false; // OTP sebelumnya masih berlaku
    }
    throw new ForbiddenError("Please verify your email first.", {
      code: "EMAIL_NOT_VERIFIED",
      otp_sent: otpSent,
    });
  }

  // Generating JWT Token
  const token = signAccessToken({
    userId: user.user_id,
    email: user.email,
    role: user.role,
  });

  // Return user without password and token for safety
  const { password: _, ...userWithoutPassword } = user;
  return { user: userWithoutPassword, token };
};

export const requestPasswordReset = async (email: string) => {
  const user = await findUserByEmail(email);
  if (!user || !user.is_verified) return;

  try {
    await createOtp(email, "reset");
  } catch (error) {
    if (error instanceof TooManyRequestsError) return;
    throw error;
  }
};

export const resetPassword = async (email: string, otp: string, newPassword: string) => {
  const isValid = await verifyOtp(email, otp, "reset");
  const user = isValid ? await findUserByEmail(email) : null;
  if (!user) {
    throw new BadRequestError("Invalid or expired code");
  }

  const salt = await bcrypt.genSalt(10);
  await prisma.user.update({
    where: { user_id: user.user_id },
    data: { password: await bcrypt.hash(newPassword, salt) },
  });

  await revokeAllUserTokens(user.user_id);
};

// Logout dari perangkat ini: token yang sedang dipakai dicabut
export const logoutUser = async (token: string) => {
  const { exp } = verifyAccessToken(token);
  await revokeToken(token, exp);
};

// Logout dari semua perangkat: semua token yang sudah pernah dibuat dicabut
export const logoutAllDevices = (userId: string) => revokeAllUserTokens(userId);
