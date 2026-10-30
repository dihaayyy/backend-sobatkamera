import type { Role } from "@prisma/client";
import { ForbiddenError } from "../errors/AppError.js";

// Aturan akses dipusatkan di sini supaya controller/service tidak menulis ulang
// `x.user_id === userId || role === "ADMIN"` di banyak tempat.

// Pelaku aksi (diambil dari req.user)
export interface Actor {
  userId: string;
  role: Role | string;
}

// Bentuk minimal transaksi sewa/beli: pemesan + pemilik produknya
interface TransactionParties {
  user_id: string;
  product: { owner_id: string };
}

export const isAdminActor = (actor: Actor) => actor.role === "ADMIN";

// Data milik user sendiri (ulasan, profil, dll.) atau admin
export const isSelfOrAdmin = (actor: Actor, ownerUserId: string) =>
  actor.userId === ownerUserId || isAdminActor(actor);

// Pemilik produk atau admin boleh mengubah produk
export const canManageProduct = (actor: Actor, product: { owner_id: string }) =>
  isSelfOrAdmin(actor, product.owner_id);

// Penyewa/pembeli, pemilik produk, atau admin boleh melihat transaksi
export const canAccessTransaction = (actor: Actor, transaction: TransactionParties) =>
  transaction.user_id === actor.userId || canManageProduct(actor, transaction.product);

// Hanya pemilik produk atau admin yang boleh memproses transaksi
// (konfirmasi, status pengiriman, pembayaran, deposit)
export const canManageTransaction = (actor: Actor, transaction: TransactionParties) =>
  canManageProduct(actor, transaction.product);

export const canCancelTransaction = (
  actor: Actor,
  transaction: TransactionParties & { status: string }
) =>
  canManageTransaction(actor, transaction) ||
  (transaction.user_id === actor.userId && transaction.status === "pending");

// Lempar 403 kalau tidak diizinkan
export const assertAccess = (allowed: boolean, message: string) => {
  if (!allowed) throw new ForbiddenError(message);
};
