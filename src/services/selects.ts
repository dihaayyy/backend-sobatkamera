import type { Prisma } from "@prisma/client";

// Data kontak user yang boleh ikut di respons transaksi
export const userContactSelect = {
  user_id: true,
  name: true,
  fullname: true,
  email: true,
} satisfies Prisma.UserSelect;

// Detail transaksi sewa/beli: pemesan + produk beserta pemiliknya
export const transactionDetailInclude = {
  user: { select: userContactSelect },
  product: { include: { owner: { select: userContactSelect } } },
} satisfies Prisma.RentalTransactionInclude & Prisma.SaleTransactionInclude;
