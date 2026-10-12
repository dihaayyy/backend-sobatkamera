import prisma from "../config/prisma.js";
import { sendOTPEmail } from "../config/mailer.js";

// Generate random 6-digit-OTP
const generateOTP = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

// Storing the OTP in Database
export const createOtp = async (email: string) => {
  const otp = generateOTP();
  const expiresAt = new Date();
  expiresAt.setMinutes(expiresAt.getMinutes() + 10); // OTP will expire in 10 minutes

  try {
    // Delete any existing OTPs for this Email
    await prisma.oTP.deleteMany({
      where: { email },
    });

    // Creating new OTP
    await prisma.oTP.create({
      data: {
        email,
        code: otp,
        expires_at: expiresAt,
      },
    });

    // Sending OTP to Email
    await sendOTPEmail(email, "", otp);
    return true;
  } catch (error) {
    console.error("Error creating OTP:", error);
    throw new Error("Failed to create OTP: " + error.message);
  }
};

// Verify OTP
export const verifyOtp = async (email: string, otp: string) => {
  const otpData = await prisma.oTP.findFirst({
    where: {
      email,
      code: otp,
      expires_at: {
        gt: new Date(),
      },
    },
  });

  if (!otpData) {
    return false;
  }

  // Delete the OTP once OTP is used
  await prisma.oTP.delete({
    where: { id: otpData.id },
  });
  return true;
};
