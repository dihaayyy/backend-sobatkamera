import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import prisma from "../config/prisma.js";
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
  if (existingUserByEmail) {
    throw new Error("Email is already registered");
  }

  // Creating new user
  const user = await createUser(userData);

  // Return user without password for user safety
  const { password, ...userWithoutPassword } = user;
  return userWithoutPassword;
};

export const verifyUserOtp = async (email: string, otp: string) => {
  // Find user by Email
  const user = await findUserByEmail(email);
  if (!user) {
    throw new Error("User not found");
  }

  if (user.is_verified) {
    throw new Error("User is already verified");
  }

  // Update user verification status
  const updatedUser = await prisma.user.update({
    where: { email },
    data: { is_verified: true },
  });

  // Return user without password for safety
  const { password, ...userWithoutPassword } = user;
  return userWithoutPassword;
};

export const loginUser = async (email: string, password: string) => {
  // Find user
  const user = await findUserByEmail(email);
  if (!user) {
    throw new Error("User not found");
  }

  // Check if user's email is already verified
  if (!user.is_verified) {
    throw new Error("Please verify your email first.");
  }

  // Validating the Password
  const isPasswordValid = await validatePassword(password, user.password);
  if (!isPasswordValid) {
    throw new Error("Invalid password");
  }

  // Generating JWT Token
  const token = jwt.sign(
    {
      userId: user.user_id,
      email: user.email,
      role: user.role,
    },
    process.env.JWT_SECRET as string,
    {
      expiresIn: (process.env.JWT_EXPIRATION ||
        "1d") as jwt.SignOptions["expiresIn"],
    }
  );

  // Return user without password and token for safety
  const { password: _, ...userWithoutPassword } = user;
  return { user: userWithoutPassword, token };
};
