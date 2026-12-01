import type {
  FulfillmentStatus,
  Prisma,
  Product,
  TransactionStatus,
} from "@prisma/client";
import prisma from "../config/prisma.js";
import { getPagination, pageMeta } from "../utils/pagination.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../errors/AppError.js";
import type { CreateSaleInput, UpdateSaleInput } from "../models/sale.model.js";
import { getPaymentDeadline, isCodCourier, isOnlinePayment } from "../utils/payment.js";
import { cancelActiveSales } from "./saleCancellation.service.js";
import { cancelPackage, completePackage, confirmPackage } from "./shipping.service.js";
import {
  assertPaymentMethodAvailable,
  createPaymentForOrders,
  expireUnpaidPayment,
  startOnlinePayment,
} from "./payment.service.js";
import {
  cancelPaymentExpiry,
  schedulePaymentExpiry,
} from "../queues/producers.js";
import {
  createNotification,
  resolvePaymentNotifications,
} from "./notification.service.js";
import { invalidateProductCache } from "./productCache.service.js";
import { buyerOrderProductSelect } from "./product.service.js";
import {
  saleShipmentSelect,
  transactionDetailInclude,
  userContactSelect,
} from "./selects.js";
import {
  assertAccess,
  canAccessTransaction,
  canCancelTransaction,
  isAdminActor,
  isSelfOrAdmin,
} from "../utils/access.js";

// Pesanan kurir: status pengiriman diperbarui otomatis dari agregator
const COURIER_FULFILLMENT_MESSAGE =
  "Courier deliveries are updated automatically from the courier's tracking";

export interface SaleFilters {
  page?: number | string;
  limit?: number | string;
  status?: string;
  fulfillment_status?: string;
  user_id?: string;
  product_id?: string;
  payment_method?: string;
}

// Ambil penjualan beserta pemilik produknya (untuk cek akses)
const findSaleOrThrow = async (id: string) => {
  const sale = await prisma.saleTransaction.findUnique({
    where: { sale_transaction_id: id },
    include: { product: { select: { owner_id: true } } },
  });

  if (!sale) {
    throw new NotFoundError("Sale transaction not found");
  }

  return sale;
};

// Get all sale transactions with filtering
export const getAllSales = async (filters: SaleFilters = {}) => {
  const {
    page = 1,
    limit = 10,
    status,
    fulfillment_status,
    user_id,
    product_id,
    payment_method,
  } = filters;

  const { currentPage, take, skip } = getPagination(page, limit);
  const where: Prisma.SaleTransactionWhereInput = {};

  if (status) where.status = status as TransactionStatus;
  if (fulfillment_status)
    where.fulfillment_status = fulfillment_status as FulfillmentStatus;
  if (user_id) where.user_id = user_id;
  if (product_id) where.product_id = product_id;
  if (payment_method) {
    where.payment_method = { contains: payment_method, mode: "insensitive" };
  }

  const [sales, totalSales] = await Promise.all([
    prisma.saleTransaction.findMany({
      where,
      include: {
        user: { select: userContactSelect },
        product: {
          select: {
            product_id: true,
            nama_kamera: true,
            deskripsi: true,
            harga_jual: true,
            stok_jual: true,
            owner: { select: userContactSelect },
          },
        },
      },
      orderBy: { created_at: "desc" },
      skip,
      take,
    }),
    prisma.saleTransaction.count({ where }),
  ]);

  return { sales, meta: pageMeta(totalSales, currentPage, take) };
};

// Get sale transaction by ID
export const getSaleById = async (id: string) => {
  const sale = await prisma.saleTransaction.findUnique({
    where: { sale_transaction_id: id },
    include: { ...transactionDetailInclude, shipment: { select: saleShipmentSelect } },
  });

  if (!sale) {
    throw new NotFoundError("Sale transaction not found");
  }

  return sale;
};

type PurchasableProduct = Pick<
  Product,
  "product_id" | "owner_id" | "status" | "stok_jual" | "harga_jual"
>;

export const assertPurchasable = (
  product: PurchasableProduct,
  userId: string,
  quantity = 1,
) => {
  if (product.status !== "published") {
    throw new BadRequestError("Product is not available for sale");
  }

  if (product.stok_jual <= 0) {
    throw new BadRequestError("Product is out of stock for sale");
  }

  if (product.stok_jual < quantity) {
    throw new BadRequestError(`Only ${product.stok_jual} left in stock`);
  }

  if (!product.harga_jual) {
    throw new BadRequestError("Product is not available for sale");
  }

  // Check if user is trying to buy their own product
  if (product.owner_id === userId) {
    throw new BadRequestError("You cannot buy your own product");
  }
};

export const insertSale = async (
  tx: Prisma.TransactionClient,
  params: {
    product: PurchasableProduct;
    userId: string;
    quantity?: number; // default 1
    paymentMethod?: string | null;
    shippingAddress?: string | null;
    shipmentId?: string | null; // paket kurir; kosong = ambil di toko
  },
) => {
  const { product, userId } = params;
  const quantity = params.quantity ?? 1;
  const paymentDeadline = getPaymentDeadline(params.paymentMethod);

  const { count } = await tx.product.updateMany({
    where: { product_id: product.product_id, stok_jual: { gte: quantity } },
    data: { stok_jual: { decrement: quantity } },
  });
  if (count === 0) {
    throw new ConflictError(
      quantity > 1 ? "Not enough stock left for this quantity" : "Product is out of stock for sale"
    );
  }

  // Create sale transaction
  const sale = await tx.saleTransaction.create({
    data: {
      product_id: product.product_id,
      user_id: userId,
      quantity,
      // harga_jual sudah dicek tidak null di assertPurchasable
      total_harga: product.harga_jual!.mul(quantity),
      payment_method: params.paymentMethod || null,
      shipping_method: params.shipmentId ? "COURIER" : "PICKUP",
      shipping_address: params.shippingAddress || null,
      shipment_id: params.shipmentId ?? null,
      payment_deadline: paymentDeadline,
      status: "pending",
    },
    include: transactionDetailInclude,
  });

  // Ingatkan pembeli untuk membayar sebelum tenggat
  if (paymentDeadline) {
    await createNotification(
      {
        user_id: userId,
        product_id: sale.product_id,
        type: "payment_deadline",
        transaction_type: "beli",
        deadline: paymentDeadline,
        amount: sale.total_harga,
        sale_transaction_id: sale.sale_transaction_id,
      },
      tx,
    );
  }

  await createNotification(
    {
      user_id: product.owner_id,
      product_id: sale.product_id,
      type: "new_order",
      transaction_type: "beli",
      amount: sale.total_harga,
      deadline: paymentDeadline,
      sale_transaction_id: sale.sale_transaction_id,
    },
    tx,
  );

  return sale;
};

// Dijadwalkan setelah transaksi database ter-commit
export const afterSaleCreated = (sale: {
  sale_transaction_id: string;
  payment_deadline: Date | null;
}) =>
  schedulePaymentExpiry(
    "sale",
    sale.sale_transaction_id,
    sale.payment_deadline,
  );

// Create new sale transaction
export const createSale = async (saleData: CreateSaleInput, userId: string) => {
  // Validate product exists and has sale stock
  const product = await prisma.product.findUnique({
    where: { product_id: saleData.product_id },
  });

  if (!product) {
    throw new NotFoundError("Product not found");
  }

  assertPurchasable(product, userId);
  assertPaymentMethodAvailable(saleData.payment_method);

  // Start transaction to create sale and update stock
  const { sale, paymentId } = await prisma.$transaction(async (tx) => {
    const sale = await insertSale(tx, {
      product,
      userId,
      paymentMethod: saleData.payment_method,
      shippingAddress: saleData.shipping_address,
    });
    const payment = isOnlinePayment(sale.payment_method)
      ? await createPaymentForOrders(tx, { userId, rentals: [], sales: [sale] })
      : null;
    return { sale, paymentId: payment?.payment_id ?? null };
  });

  await afterSaleCreated(sale);
  await invalidateProductCache(); // stok jual berkurang

  const payment = paymentId
    ? {
        payment_id: paymentId,
        invoice_url: await startOnlinePayment(paymentId),
      }
    : null;
  return { ...sale, payment_id: paymentId, payment };
};

// Update sale transaction
export const updateSale = async (
  id: string,
  saleData: UpdateSaleInput,
  userId: string,
  userRole: string,
) => {
  const sale = await findSaleOrThrow(id);

  // Metode bayar & alamat kirim milik pembeli (atau admin)
  assertAccess(
    isSelfOrAdmin({ userId, role: userRole }, sale.user_id),
    "Unauthorized to update this sale",
  );

  // Prevent updates if sale is completed or cancelled
  if (sale.status === "completed" || sale.status === "cancelled") {
    throw new ForbiddenError("Cannot update completed or cancelled sale");
  }

  if (sale.shipment_id && saleData.shipping_address !== undefined) {
    throw new BadRequestError(
      "The address of a courier delivery cannot be changed. Cancel and order again instead",
    );
  }

  return prisma.saleTransaction.update({
    where: { sale_transaction_id: id },
    data: saleData,
    include: transactionDetailInclude,
  });
};

// Cancel sale transaction
export const cancelSale = async (
  id: string,
  userId: string,
  userRole: string,
) => {
  const sale = await findSaleOrThrow(id);

  // Check authorization (buyer, product owner, or admin can see it)
  assertAccess(
    canAccessTransaction({ userId, role: userRole }, sale),
    "Unauthorized to cancel this sale",
  );

  if (sale.status === "completed") {
    throw new ForbiddenError("Cannot cancel completed sale");
  }

  if (sale.status === "cancelled") {
    throw new ForbiddenError("Sale is already cancelled");
  }

  assertAccess(
    canCancelTransaction({ userId, role: userRole }, sale),
    "Orders can only be cancelled by the buyer before the store confirms them",
  );

  if (sale.shipment_id) {
    const byBuyer = sale.user_id === userId && !isAdminActor({ userId, role: userRole });
    await cancelPackage(sale.shipment_id, { notifyBuyer: !byBuyer });
  } else {
    await cancelSaleTransaction(sale);
  }

  return prisma.saleTransaction.findUniqueOrThrow({
    where: { sale_transaction_id: id },
  });
};

const cancelSaleTransaction = async (sale: {
  sale_transaction_id: string;
  product_id: string;
  quantity: number;
  payment_id: string | null;
}) => {
  await prisma.$transaction(async (tx) => {
    const cancelled = await cancelActiveSales(tx, [sale]);
    if (cancelled.length === 0) {
      throw new ForbiddenError("Sale is already completed or cancelled");
    }
  });

  await cancelPaymentExpiry("sale", sale.sale_transaction_id);
  await expireUnpaidPayment(sale.payment_id);
  await invalidateProductCache();
};

// Filter status yang sama untuk riwayat pembeli dan daftar pesanan pemilik
const saleStatusFilter = ({
  status,
  fulfillment_status,
}: SaleFilters): Prisma.SaleTransactionWhereInput => ({
  ...(status && { status: status as TransactionStatus }),
  ...(fulfillment_status && {
    fulfillment_status: fulfillment_status as FulfillmentStatus,
  }),
});

// Get user's purchase history
export const getUserSales = async (
  userId: string,
  filters: SaleFilters = {},
) => {
  const { currentPage, take, skip } = getPagination(filters.page, filters.limit);
  const where: Prisma.SaleTransactionWhereInput = {
    user_id: userId,
    ...saleStatusFilter(filters),
  };

  const [sales, totalSales] = await Promise.all([
    prisma.saleTransaction.findMany({
      where,
      include: {
        product: { select: buyerOrderProductSelect },
        shipment: { select: saleShipmentSelect },
      },
      orderBy: { created_at: "desc" },
      skip,
      take,
    }),
    prisma.saleTransaction.count({ where }),
  ]);

  return { sales, meta: pageMeta(totalSales, currentPage, take) };
};

// Get sales for user's products (as owner)
export const getOwnerSales = async (
  ownerId: string,
  filters: SaleFilters = {},
) => {
  const { currentPage, take, skip } = getPagination(filters.page, filters.limit);
  const where: Prisma.SaleTransactionWhereInput = {
    product: { owner_id: ownerId },
    ...saleStatusFilter(filters),
  };

  const [sales, totalSales] = await Promise.all([
    prisma.saleTransaction.findMany({
      where,
      include: {
        user: { select: userContactSelect },
        product: {
          select: {
            product_id: true,
            nama_kamera: true,
            deskripsi: true,
            harga_jual: true,
          },
        },
        shipment: { select: saleShipmentSelect },
      },
      orderBy: { created_at: "desc" },
      skip,
      take,
    }),
    prisma.saleTransaction.count({ where }),
  ]);

  return { sales, meta: pageMeta(totalSales, currentPage, take) };
};

// Update fulfillment status: diproses / siap_diambil / diantar / sampai (Admin/Owner only)
export const updateSaleFulfillmentStatus = async (
  id: string,
  fulfillmentStatus: FulfillmentStatus,
) => {
  const sale = await findSaleOrThrow(id);

  if (sale.shipment_id) {
    throw new BadRequestError(COURIER_FULFILLMENT_MESSAGE);
  }

  if (sale.status !== "confirmed") {
    throw new BadRequestError(
      "Sale must be confirmed before updating fulfillment status",
    );
  }

  if (sale.payment_deadline && !sale.paid_at) {
    throw new BadRequestError(
      "Payment must be confirmed before handing over the item",
    );
  }

  return prisma.$transaction(async (tx) => {
    const updatedSale = await tx.saleTransaction.update({
      where: { sale_transaction_id: id },
      data: { fulfillment_status: fulfillmentStatus },
      include: transactionDetailInclude,
    });

    await createNotification(
      {
        user_id: sale.user_id,
        product_id: sale.product_id,
        type: "order",
        transaction_type: "beli",
        order_status: fulfillmentStatus,
        sale_transaction_id: id,
      },
      tx,
    );

    return updatedSale;
  });
};

// Mark sale as paid (Admin/Owner only)
export const markSaleAsPaid = async (id: string) => {
  const sale = await findSaleOrThrow(id);

  if (sale.status === "cancelled") {
    throw new BadRequestError("Cannot pay a cancelled sale");
  }

  if (sale.paid_at) {
    throw new BadRequestError("Sale is already paid");
  }

  if (isOnlinePayment(sale.payment_method)) {
    throw new BadRequestError("Online payments are confirmed automatically by Xendit");
  }

  if (isCodCourier(sale.payment_method)) {
    throw new BadRequestError(
      "COD orders are marked as paid automatically once the courier remits the payment",
    );
  }

  const paidSale = await prisma.$transaction(async (tx) => {
    const updatedSale = await tx.saleTransaction.update({
      where: { sale_transaction_id: id },
      data: { paid_at: new Date() },
    });

    await resolvePaymentNotifications({ sale_transaction_id: id }, tx);

    return updatedSale;
  });

  await cancelPaymentExpiry("sale", id);

  return paidSale;
};

// Update sale status (Admin/Owner only)
export const updateSaleStatus = async (
  id: string,
  status: TransactionStatus,
) => {
  const sale = await findSaleOrThrow(id);

  if (sale.shipment_id && status !== "pending") {
    if (status === "confirmed") await confirmPackage(sale.shipment_id);
    else if (status === "cancelled") await cancelPackage(sale.shipment_id, { notifyBuyer: true });
    else await completePackage(sale.shipment_id);
    return getSaleById(id);
  }

  if (status === "confirmed" && sale.payment_deadline && !sale.paid_at) {
    throw new BadRequestError(
      "Payment must be confirmed before accepting this sale",
    );
  }
  if (status === "completed" && !sale.paid_at) {
    throw new BadRequestError(
      "Payment must be confirmed before completing this sale",
    );
  }

  if (status === "cancelled") {
    await cancelSaleTransaction(sale);
  } else {
    const { count } = await prisma.saleTransaction.updateMany({
      where: {
        sale_transaction_id: id,
        status: { notIn: ["completed", "cancelled"] },
      },
      data: { status },
    });
    if (count === 0) {
      throw new BadRequestError(
        "Completed or cancelled sales cannot change status",
      );
    }
  }

  const updatedSale = await getSaleById(id);

  // Detail produk menampilkan status penjualan
  await invalidateProductCache();

  return updatedSale;
};
