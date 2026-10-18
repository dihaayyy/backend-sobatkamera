import type { Role } from "@prisma/client";
import prisma from "../config/prisma.js";
import { BadRequestError, NotFoundError } from "../errors/AppError.js";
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

// Change a user's role (Admin only).
// Semua token lama user dicabut, karena token membawa role lama di dalamnya;
// user harus login ulang untuk mendapat token dengan role baru.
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

    // Di dalam transaksi: kalau Redis mati (503), perubahan role ikut dibatalkan,
    // jadi tidak ada keadaan role sudah berubah tetapi token lama masih berlaku.
    await revokeAllUserTokens(targetUserId);

    return updatedUser;
  });
};
