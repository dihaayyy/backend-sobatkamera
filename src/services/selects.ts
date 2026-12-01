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

export const saleShipmentSelect = {
  shipment_id: true,
  provider: true,
  status: true,
  courier_code: true,
  courier_name: true,
  courier_service: true,
  courier_service_name: true,
  etd: true,
  shipping_cost: true,
  weight_gram: true,
  is_cod: true,
  cod_amount: true,
  cod_remitted_at: true,
  tracking_number: true,
  destination_address: true,
  destination_postal_code: true,
  created_at: true,
  sales: {
    select: {
      sale_transaction_id: true,
      status: true,
      quantity: true,
      total_harga: true,
      product: { select: { product_id: true, nama_kamera: true, gambar: true } },
    },
    orderBy: { created_at: "asc" },
  },
} satisfies Prisma.ShipmentSelect;

// Detail transaksi sewa/beli: pemesan + produk beserta pemiliknya
export const transactionDetailInclude = {
  user: { select: userContactSelect },
  product: { include: { owner: { select: userContactSelect } } },
} satisfies Prisma.RentalTransactionInclude & Prisma.SaleTransactionInclude;
