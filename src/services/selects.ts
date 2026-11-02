import type { Prisma } from "@prisma/client";

export const userSummarySelect = {
  user_id: true,
  name: true,
  fullname: true,
} satisfies Prisma.UserSelect;

export const userContactSelect = {
  ...userSummarySelect,
  email: true,
} satisfies Prisma.UserSelect;

// Detail transaksi sewa/beli: pemesan + produk beserta pemiliknya
export const transactionDetailInclude = {
  user: { select: userContactSelect },
  product: { include: { owner: { select: userContactSelect } } },
} satisfies Prisma.RentalTransactionInclude & Prisma.SaleTransactionInclude;
