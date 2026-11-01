import type { Role } from "@prisma/client";
import bcrypt from "bcrypt";
import prisma from "../config/prisma.js";
import { signAccessToken } from "../config/jwt.js";
import { BadRequestError, NotFoundError } from "../errors/AppError.js";
import type { UpdateProfileInput } from "../models/user.model.js";
import { revokeAllUserTokens } from "./tokenRevocation.service.js";

const userSelect = {
  user_id: true,
  name: true,
  fullname: true,
  email: true,
  role: true,
  is_verified: true,
  created_at: true,
} as const;

// ---- Akun milik user yang login ----

export const getProfile = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { user_id: userId },
    select: userSelect,
  });
  if (!user) throw new NotFoundError("User not found");
  return user;
};

export const updateProfile = (userId: string, data: UpdateProfileInput) =>
  prisma.user.update({
    where: { user_id: userId },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.fullname !== undefined && { fullname: data.fullname || null }),
    },
    select: userSelect,
  });

export const changePassword = async (
  userId: string,
  currentPassword: string,
  newPassword: string
) => {
  const user = await prisma.user.findUnique({ where: { user_id: userId } });
  if (!user) throw new NotFoundError("User not found");

  if (!(await bcrypt.compare(currentPassword, user.password))) {
    throw new BadRequestError("Current password is incorrect");
  }
  if (await bcrypt.compare(newPassword, user.password)) {
    throw new BadRequestError("New password must be different from the current password");
  }

  const salt = await bcrypt.genSalt(10);
  await prisma.user.update({
    where: { user_id: userId },
    data: { password: await bcrypt.hash(newPassword, salt) },
  });
  await revokeAllUserTokens(userId);

  return {
    token: signAccessToken({ userId: user.user_id, email: user.email, role: user.role }),
  };
};

// Change a user's role (Admin only).
export const updateUserRole = async (
  targetUserId: string,
  role: Role,
  adminId: string
) => {
  // Mencegah admin menurunkan dirinya sendiri (dan aplikasi kehilangan admin terakhir)
  if (targetUserId === adminId) {
    throw new BadRequestError("You cannot change your own role");
  }

  const user = await prisma.user.findUnique({
    where: { user_id: targetUserId },
    select: userSelect,
  });

  if (!user) {
    throw new NotFoundError("User not found");
  }

  // Role tidak berubah: tidak perlu mencabut token
  if (user.role === role) {
    return user;
  }

  return prisma.$transaction(async (tx) => {
    const updatedUser = await tx.user.update({
      where: { user_id: targetUserId },
      data: { role },
      select: userSelect,
    });

    // Di dalam transaksi: kalau Redis mati (503), perubahan role ikut dibatalkan.
    await revokeAllUserTokens(targetUserId);

    return updatedUser;
  });
};
