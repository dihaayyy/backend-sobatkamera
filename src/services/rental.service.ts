import type {
  DepositStatus,
  FulfillmentStatus,
  Prisma,
  Product,
  TransactionStatus,
} from "@prisma/client";
import prisma from "../config/prisma.js";
import { getPagination } from "../utils/pagination.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../errors/AppError.js";
import type {
  CreateRentalInput,
  UpdateRentalInput,
} from "../models/rental.model.js";
import {
  defaultDeposit,
  getPaymentDeadline,
  isOnlinePayment,
  rentalAmountDue,
} from "../utils/payment.js";
import {
  assertPaymentMethodAvailable,
  createPaymentForOrders,
  expireUnpaidPayment,
  startOnlinePayment,
} from "./payment.service.js";
import { rentalReach, type Coordinates, type StoreLocation } from "../utils/geo.js";
import {
  cancelPaymentExpiry,
  rescheduleRentalReminder,
  schedulePaymentExpiry,
  scheduleRentalReminder,
} from "../queues/producers.js";
import {
  createNotification,
  resolvePaymentNotifications,
} from "./notification.service.js";
import { invalidateProductCache } from "./productCache.service.js";
import { buyerOrderProductSelect } from "./product.service.js";
import {
  assertAccess,
  canAccessTransaction,
  canCancelTransaction,
  canManageTransaction,
  isSelfOrAdmin,
} from "../utils/access.js";

export interface RentalFilters {
  page?: number | string;
  limit?: number | string;
  status?: string;
  deposit_status?: string;
  fulfillment_status?: string;
  user_id?: string;
  product_id?: string;
  start_date?: string;
  end_date?: string;
  payment_method?: string;
}

// ---- Ketersediaan unit sewa ----
const ACTIVE_RENTAL_STATUSES: TransactionStatus[] = ["pending", "confirmed"];

const lockProductForRental = async (
  tx: Prisma.TransactionClient,
  productId: string,
) => {
  const rows = await tx.$queryRaw<{ stok_sewa: number }[]>`
    SELECT "stok_sewa" FROM "Product" WHERE "product_id" = ${productId} FOR UPDATE
  `;
  if (rows.length === 0) throw new NotFoundError("Product not found");
  return rows[0].stok_sewa;
};

const assertRentalAvailable = async (
  tx: Prisma.TransactionClient,
  params: {
    productId: string;
    stokSewa: number;
    start: Date;
    end: Date;
    excludeRentalId?: string; // saat mengubah tanggal, sewa itu sendiri tidak dihitung
  },
) => {
  const overlapping = await tx.rentalTransaction.count({
    where: {
      product_id: params.productId,
      status: { in: ACTIVE_RENTAL_STATUSES },
      tanggal_mulai: { lt: params.end },
      tanggal_selesai: { gt: params.start },
      ...(params.excludeRentalId && {
        NOT: { rental_transaction_id: params.excludeRentalId },
      }),
    },
  });

  if (overlapping >= params.stokSewa) {
    throw new ConflictError("Product is already booked for the selected dates");
  }
};

// Get all rental transactions with filtering
export const getAllRentals = async (filters: RentalFilters = {}) => {
  const {
    page = 1,
    limit = 10,
    status,
    deposit_status,
    fulfillment_status,
    user_id,
    product_id,
    start_date,
    end_date,
    payment_method, // ✅ TAMBAHAN BARU
  } = filters;

  const { currentPage, take, skip } = getPagination(page, limit);
  const where: Prisma.RentalTransactionWhereInput = {};

  // Filter by status
  if (status) {
    where.status = status as TransactionStatus;
  }

  // Filter by fulfillment status
  if (fulfillment_status) {
    where.fulfillment_status = fulfillment_status as FulfillmentStatus;
  }

  // Filter by deposit status
  if (deposit_status) {
    where.deposit_status = deposit_status as DepositStatus;
  }

  // Filter by user
  if (user_id) {
    where.user_id = user_id;
  }

  // Filter by product
  if (product_id) {
    where.product_id = product_id;
  }

  // Filter by payment method ✅ TAMBAHAN BARU
  if (payment_method) {
    where.payment_method = { contains: payment_method, mode: "insensitive" };
  }

  // Filter by date range
  if (start_date || end_date) {
    const tanggalMulai: Prisma.DateTimeFilter = {};
    if (start_date) tanggalMulai.gte = new Date(start_date);
    if (end_date) tanggalMulai.lte = new Date(end_date);
    where.tanggal_mulai = tanggalMulai;
  }

  const [rentals, totalRentals] = await Promise.all([
    prisma.rentalTransaction.findMany({
      where,
      include: {
        user: {
          select: {
            user_id: true,
            name: true,
            fullname: true,
            email: true,
          },
        },
        product: {
          select: {
            product_id: true,
            nama_kamera: true,
            deskripsi: true,
            harga_sewa_per_hari: true,
            stok_sewa: true,
            owner: {
              select: {
                user_id: true,
                name: true,
                fullname: true,
                email: true,
              },
            },
          },
        },
      },
      orderBy: { created_at: "desc" },
      skip,
      take,
    }),
    prisma.rentalTransaction.count({ where }),
  ]);

  return {
    rentals,
    meta: {
      total: totalRentals,
      page: currentPage,
      limit: take,
      totalPages: Math.ceil(totalRentals / take),
    },
  };
};

// Get rental transaction by ID
export const getRentalById = async (id: string) => {
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: id },
    include: {
      user: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          email: true,
        },
      },
      product: {
        include: {
          owner: {
            select: {
              user_id: true,
              name: true,
              fullname: true,
              email: true,
            },
          },
        },
      },
    },
  });

  if (!rental) {
    throw new NotFoundError("Rental transaction not found");
  }

  return rental;
};

type RentableProduct = Pick<
  Product,
  "product_id" | "owner_id" | "status" | "stok_sewa" | "harga_sewa_per_hari"
>;

export const assertRentable = (product: RentableProduct, userId: string) => {
  if (product.status !== "published") {
    throw new BadRequestError("Product is not available for rental");
  }

  if (product.stok_sewa <= 0) {
    throw new BadRequestError("Product is out of stock for rental");
  }

  if (!product.harga_sewa_per_hari) {
    throw new BadRequestError("Product is not available for rental");
  }

  // Check if user is trying to rent their own product
  if (product.owner_id === userId) {
    throw new BadRequestError("You cannot rent your own product");
  }
};

export const storeLocationSelect = {
  latitude: true,
  longitude: true,
  radius_sewa_km: true,
} satisfies Prisma.StoreSelect;

// Jangkauan sewa juga dicek di sini, bukan hanya lewat tombol yang dimatikan di UI.
export const assertInRentalRange = (
  store: StoreLocation | null | undefined,
  buyer?: Coordinates,
) => {
  // Toko yang belum menandai lokasinya di peta tidak membatasi jangkauan
  if (!store || store.latitude === null || store.longitude === null) return;

  if (!buyer) {
    throw new BadRequestError(
      `This store only rents within ${store.radius_sewa_km} km. Share your location to continue`,
    );
  }

  const { jarak_km, dalam_jangkauan_sewa } = rentalReach(store, buyer);
  if (!dalam_jangkauan_sewa) {
    throw new BadRequestError(
      `Your location is ${jarak_km} km from the store, outside its ${store.radius_sewa_km} km rental range`,
    );
  }
};

export const insertRental = async (
  tx: Prisma.TransactionClient,
  params: {
    product: RentableProduct;
    userId: string;
    start: Date;
    end: Date;
    paymentMethod?: string | null;
  },
) => {
  const { product, userId, start, end } = params;

  // Calculate rental duration and total price
  const rentalDays = Math.ceil(
    (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
  );
  const totalHarga = Number(product.harga_sewa_per_hari) * rentalDays;
  const paymentDeadline = getPaymentDeadline(params.paymentMethod);

  // 1. Kunci produk, lalu cek ketersediaan dengan data terbaru.
  //    Kalau dua orang memesan tanggal yang sama bersamaan, yang kedua menunggu
  //    sampai yang pertama commit, lalu melihat pesanannya dan ditolak.
  const stokSewa = await lockProductForRental(tx, product.product_id);
  await assertRentalAvailable(tx, {
    productId: product.product_id,
    stokSewa,
    start,
    end,
  });

  // 2. Create rental transaction
  const rental = await tx.rentalTransaction.create({
    data: {
      product_id: product.product_id,
      user_id: userId,
      tanggal_mulai: start,
      tanggal_selesai: end,
      total_harga: totalHarga,
      deposit_amount: defaultDeposit(totalHarga),
      payment_method: params.paymentMethod || null,
      payment_deadline: paymentDeadline,
      status: "pending",
      deposit_status: "pending",
    },
    include: {
      user: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          email: true,
        },
      },
      product: {
        include: {
          owner: {
            select: {
              user_id: true,
              name: true,
              fullname: true,
              email: true,
            },
          },
        },
      },
    },
  });

  // 3. Ingatkan penyewa untuk membayar sebelum tenggat
  if (paymentDeadline) {
    await createNotification(
      {
        user_id: userId,
        product_id: rental.product_id,
        type: "payment_deadline",
        transaction_type: "sewa",
        deadline: paymentDeadline,
        amount: rentalAmountDue(rental),
        rental_transaction_id: rental.rental_transaction_id,
      },
      tx,
    );
  }

  return rental;
};

// Dijadwalkan setelah transaksi database ter-commit
export const afterRentalCreated = async (rental: {
  rental_transaction_id: string;
  payment_deadline: Date | null;
  tanggal_selesai: Date;
}) => {
  await schedulePaymentExpiry(
    "rental",
    rental.rental_transaction_id,
    rental.payment_deadline,
  );
  await scheduleRentalReminder(
    rental.rental_transaction_id,
    rental.tanggal_selesai,
  );
};

// Create new rental transaction
export const createRental = async (
  rentalData: CreateRentalInput,
  userId: string,
) => {
  // Validate product exists and has rental stock
  const product = await prisma.product.findUnique({
    where: { product_id: rentalData.product_id },
    include: { owner: { select: { store: { select: storeLocationSelect } } } },
  });

  if (!product) {
    throw new NotFoundError("Product not found");
  }

  assertRentable(product, userId);
  assertInRentalRange(product.owner.store, rentalData.buyer_location);
  assertPaymentMethodAvailable(rentalData.payment_method);

  const { rental, paymentId } = await prisma.$transaction(async (tx) => {
    const rental = await insertRental(tx, {
      product,
      userId,
      start: new Date(rentalData.tanggal_mulai),
      end: new Date(rentalData.tanggal_selesai),
      paymentMethod: rentalData.payment_method,
    });
    const payment = isOnlinePayment(rental.payment_method)
      ? await createPaymentForOrders(tx, { userId, rentals: [rental], sales: [] })
      : null;
    return { rental, paymentId: payment?.payment_id ?? null };
  });

  await afterRentalCreated(rental);
  await invalidateProductCache(); // jadwal sewa di detail produk bertambah

  // Bayar online: frontend mengarahkan pembeli ke invoice_url (halaman bayar Xendit)
  const payment = paymentId
    ? { payment_id: paymentId, invoice_url: await startOnlinePayment(paymentId) }
    : null;
  return { ...rental, payment_id: paymentId, payment };
};

// Update rental transaction
export const updateRental = async (
  id: string,
  rentalData: UpdateRentalInput,
  userId: string,
  userRole: string,
) => {
  // Check if rental exists
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: id },
    include: {
      user: true,
      product: { include: { owner: true } },
    },
  });

  if (!rental) {
    throw new NotFoundError("Rental transaction not found");
  }

  // Check authorization (renter, product owner, or admin can update)
  const actor = { userId, role: userRole };
  assertAccess(
    canAccessTransaction(actor, rental),
    "Unauthorized to update this rental",
  );

  // Prevent updates if rental is completed or cancelled
  if (rental.status === "completed" || rental.status === "cancelled") {
    throw new ForbiddenError("Cannot update completed or cancelled rental");
  }

  const {
    tanggal_mulai,
    tanggal_selesai,
    deposit_amount,
    payment_method, // ✅ TAMBAHAN BARU
  } = rentalData;

  // Tanggal & metode bayar milik penyewa, dan hanya selama belum dikonfirmasi pemilik
  const changesBooking =
    tanggal_mulai !== undefined ||
    tanggal_selesai !== undefined ||
    payment_method !== undefined;
  if (changesBooking) {
    assertAccess(
      isSelfOrAdmin(actor, rental.user_id),
      "Only the renter can change rental dates or payment method",
    );
    if (rental.status !== "pending") {
      throw new BadRequestError(
        "Rental dates and payment method can only be changed while the rental is pending",
      );
    }
  }

  if (
    isOnlinePayment(rental.payment_method) &&
    (tanggal_mulai !== undefined || tanggal_selesai !== undefined || deposit_amount !== undefined)
  ) {
    throw new BadRequestError(
      "Dates and deposit of online-paid rentals cannot be changed. Cancel and order again instead",
    );
  }

  // Besar deposit ditentukan pemilik produk
  if (deposit_amount !== undefined) {
    assertAccess(
      canManageTransaction(actor, rental),
      "Only the product owner can change the deposit amount",
    );
  }

  const updateData: Prisma.RentalTransactionUpdateInput = {};
  if (deposit_amount !== undefined) updateData.deposit_amount = deposit_amount;
  if (payment_method !== undefined) updateData.payment_method = payment_method;

  // Recalculate total price if dates are updated
  const changesDates = Boolean(tanggal_mulai || tanggal_selesai);
  const startDate = new Date(tanggal_mulai || rental.tanggal_mulai);
  const endDate = new Date(tanggal_selesai || rental.tanggal_selesai);
  if (changesDates) {
    if (endDate <= startDate) {
      throw new BadRequestError("End date must be after start date");
    }
    const rentalDays = Math.ceil(
      (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24),
    );
    updateData.total_harga =
      Number(rental.product.harga_sewa_per_hari) * rentalDays;

    if (tanggal_mulai) updateData.tanggal_mulai = startDate;
    if (tanggal_selesai) updateData.tanggal_selesai = endDate;
  }

  const updatedRental = await prisma.$transaction(async (tx) => {
    // Tanggal baru juga harus tersedia; pakai kunci yang sama dengan createRental
    if (changesDates) {
      const stokSewa = await lockProductForRental(tx, rental.product_id);
      await assertRentalAvailable(tx, {
        productId: rental.product_id,
        stokSewa,
        start: startDate,
        end: endDate,
        excludeRentalId: id,
      });
    }

    return tx.rentalTransaction.update({
      where: { rental_transaction_id: id },
      data: updateData,
      include: {
        user: {
          select: {
            user_id: true,
            name: true,
            fullname: true,
            email: true,
          },
        },
        product: {
          include: {
            owner: {
              select: {
                user_id: true,
                name: true,
                fullname: true,
                email: true,
              },
            },
          },
        },
      },
    });
  });

  // Pengingat H-1 mengikuti tanggal selesai terbaru
  if (tanggal_selesai) {
    await rescheduleRentalReminder(id, updatedRental.tanggal_selesai);
  }
  // Detail produk menampilkan tanggal sewa
  await invalidateProductCache();

  return updatedRental;
};

// Cancel rental transaction
export const cancelRental = async (
  id: string,
  userId: string,
  userRole: string,
) => {
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: id },
    include: {
      user: true,
      product: { include: { owner: true } },
    },
  });

  if (!rental) {
    throw new NotFoundError("Rental transaction not found");
  }

  // Check authorization (renter, product owner, or admin can cancel)
  assertAccess(
    canAccessTransaction({ userId, role: userRole }, rental),
    "Unauthorized to cancel this rental",
  );

  // Check if rental can be cancelled
  if (rental.status === "completed" || rental.status === "cancelled") {
    throw new ForbiddenError("Rental is already completed or cancelled");
  }
  assertAccess(
    canCancelTransaction({ userId, role: userRole }, rental),
    "Orders can only be cancelled by the buyer before the store confirms them",
  );

  await cancelRentalTransaction(id, rental.deposit_status, rental.payment_id);

  return prisma.rentalTransaction.findUniqueOrThrow({
    where: { rental_transaction_id: id },
    include: {
      user: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          email: true,
        },
      },
      product: {
        include: {
          owner: {
            select: {
              user_id: true,
              name: true,
              fullname: true,
              email: true,
            },
          },
        },
      },
    },
  });
};

const cancelRentalTransaction = async (
  id: string,
  depositStatus: DepositStatus,
  paymentId: string | null,
) => {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.rentalTransaction.updateMany({
      where: {
        rental_transaction_id: id,
        status: { in: ACTIVE_RENTAL_STATUSES },
      },
      data: {
        status: "cancelled",
        deposit_status: depositStatus === "paid" ? "refunded" : "pending",
      },
    });
    if (count === 0) {
      throw new ForbiddenError("Rental is already completed or cancelled");
    }

    await resolvePaymentNotifications({ rental_transaction_id: id }, tx);
  });

  await cancelPaymentExpiry("rental", id);
  // Belum dibayar online: tagihan Xendit-nya dibatalkan supaya tidak bisa dibayar lagi
  await expireUnpaidPayment(paymentId);
  await invalidateProductCache();
};

// Get user's rental history
export const getUserRentals = async (
  userId: string,
  filters: RentalFilters = {},
) => {
  const {
    page = 1,
    limit = 10,
    status,
    deposit_status,
    fulfillment_status,
  } = filters;
  const { currentPage, take, skip } = getPagination(page, limit);
  const where: Prisma.RentalTransactionWhereInput = { user_id: userId };

  if (status) where.status = status as TransactionStatus;
  if (deposit_status) where.deposit_status = deposit_status as DepositStatus;
  if (fulfillment_status)
    where.fulfillment_status = fulfillment_status as FulfillmentStatus;

  const [rentals, totalRentals] = await Promise.all([
    prisma.rentalTransaction.findMany({
      where,
      include: {
        product: { select: buyerOrderProductSelect },
      },
      orderBy: { created_at: "desc" },
      skip,
      take,
    }),
    prisma.rentalTransaction.count({ where }),
  ]);

  return {
    rentals,
    meta: {
      total: totalRentals,
      page: currentPage,
      limit: take,
      totalPages: Math.ceil(totalRentals / take),
    },
  };
};

// Get rentals for user's products (as owner)
export const getOwnerRentals = async (
  ownerId: string,
  filters: RentalFilters = {},
) => {
  const {
    page = 1,
    limit = 10,
    status,
    deposit_status,
    fulfillment_status,
  } = filters;
  const { currentPage, take, skip } = getPagination(page, limit);

  const where: Prisma.RentalTransactionWhereInput = {
    product: {
      owner_id: ownerId,
    },
  };

  if (status) where.status = status as TransactionStatus;
  if (deposit_status) where.deposit_status = deposit_status as DepositStatus;
  if (fulfillment_status)
    where.fulfillment_status = fulfillment_status as FulfillmentStatus;

  const [rentals, totalRentals] = await Promise.all([
    prisma.rentalTransaction.findMany({
      where,
      include: {
        user: {
          select: {
            user_id: true,
            name: true,
            fullname: true,
            email: true,
          },
        },
        product: {
          select: {
            product_id: true,
            nama_kamera: true,
            deskripsi: true,
            harga_sewa_per_hari: true,
          },
        },
      },
      orderBy: { created_at: "desc" },
      skip,
      take,
    }),
    prisma.rentalTransaction.count({ where }),
  ]);

  return {
    rentals,
    meta: {
      total: totalRentals,
      page: currentPage,
      limit: take,
      totalPages: Math.ceil(totalRentals / take),
    },
  };
};

// Update rental status (Admin/Owner only)
export const updateRentalStatus = async (
  id: string,
  status: TransactionStatus,
) => {
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: id },
  });

  if (!rental) {
    throw new NotFoundError("Rental transaction not found");
  }

  if (status === "confirmed" && rental.payment_deadline && !rental.paid_at) {
    throw new BadRequestError("Payment must be confirmed before accepting this rental");
  }
  if (status === "completed" && !rental.paid_at) {
    throw new BadRequestError("Payment must be confirmed before completing this rental");
  }

  if (status === "cancelled") {
    await cancelRentalTransaction(id, rental.deposit_status, rental.payment_id);
  } else {
    const { count } = await prisma.rentalTransaction.updateMany({
      where: { rental_transaction_id: id, status: { in: ACTIVE_RENTAL_STATUSES } },
      data: { status },
    });
    if (count === 0) {
      throw new BadRequestError("Completed or cancelled rentals cannot change status");
    }
  }

  const updatedRental = await prisma.rentalTransaction.findUniqueOrThrow({
    where: { rental_transaction_id: id },
    include: {
      user: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          email: true,
        },
      },
      product: {
        include: {
          owner: {
            select: {
              user_id: true,
              name: true,
              fullname: true,
              email: true,
            },
          },
        },
      },
    },
  });

  // Sewa baru dikonfirmasi: pastikan pengingat H-1 terjadwal
  if (status === "confirmed") {
    await scheduleRentalReminder(id, updatedRental.tanggal_selesai);
  }
  // Detail produk menampilkan status sewa
  await invalidateProductCache();

  return updatedRental;
};

// Update fulfillment status: diproses / siap_diambil / diantar / sampai (Admin/Owner only)
export const updateRentalFulfillmentStatus = async (
  id: string,
  fulfillmentStatus: FulfillmentStatus,
) => {
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: id },
  });

  if (!rental) {
    throw new NotFoundError("Rental transaction not found");
  }

  if (rental.status !== "confirmed") {
    throw new BadRequestError(
      "Rental must be confirmed before updating fulfillment status",
    );
  }

  if (rental.payment_deadline && !rental.paid_at) {
    throw new BadRequestError("Payment must be confirmed before handing over the item");
  }

  return prisma.$transaction(async (tx) => {
    const updatedRental = await tx.rentalTransaction.update({
      where: { rental_transaction_id: id },
      data: { fulfillment_status: fulfillmentStatus },
      include: {
        user: {
          select: {
            user_id: true,
            name: true,
            fullname: true,
            email: true,
          },
        },
        product: {
          include: {
            owner: {
              select: {
                user_id: true,
                name: true,
                fullname: true,
                email: true,
              },
            },
          },
        },
      },
    });

    await createNotification(
      {
        user_id: rental.user_id,
        product_id: rental.product_id,
        type: "order",
        transaction_type: "sewa",
        order_status: fulfillmentStatus,
        rental_transaction_id: id,
      },
      tx,
    );

    // Barang sudah di tangan penyewa: ingatkan batas pengembalian
    if (fulfillmentStatus === "sampai") {
      await createNotification(
        {
          user_id: rental.user_id,
          product_id: rental.product_id,
          type: "rental_deadline",
          transaction_type: "sewa",
          deadline: rental.tanggal_selesai,
          rental_transaction_id: id,
        },
        tx,
      );
    }

    return updatedRental;
  });
};

// Mark rental as paid (Admin/Owner only)
export const markRentalAsPaid = async (id: string) => {
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: id },
  });

  if (!rental) {
    throw new NotFoundError("Rental transaction not found");
  }

  if (rental.status === "cancelled") {
    throw new BadRequestError("Cannot pay a cancelled rental");
  }

  if (rental.paid_at) {
    throw new BadRequestError("Rental is already paid");
  }

  if (isOnlinePayment(rental.payment_method)) {
    throw new BadRequestError("Online payments are confirmed automatically by Xendit");
  }

  const paidRental = await prisma.$transaction(async (tx) => {
    const updatedRental = await tx.rentalTransaction.update({
      where: { rental_transaction_id: id },
      // Deposit dibayar bersama biaya sewa
      data: { paid_at: new Date(), deposit_status: "paid" },
    });

    await resolvePaymentNotifications({ rental_transaction_id: id }, tx);

    return updatedRental;
  });

  await cancelPaymentExpiry("rental", id);

  return paidRental;
};

// Update deposit status (Admin/Owner only)
export const updateDepositStatus = async (
  id: string,
  depositStatus: DepositStatus,
) => {
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: id },
  });

  if (!rental) {
    throw new NotFoundError("Rental transaction not found");
  }

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.rentalTransaction.updateMany({
      where: { rental_transaction_id: id, deposit_status: { not: depositStatus } },
      data: { deposit_status: depositStatus },
    });

    if (count > 0 && depositStatus === "refunded") {
      await createNotification(
        {
          user_id: rental.user_id,
          product_id: rental.product_id,
          type: "deposit_refunded",
          transaction_type: "sewa",
          amount: rental.deposit_amount,
          rental_transaction_id: id,
        },
        tx,
      );
    }
  });

  return prisma.rentalTransaction.findUniqueOrThrow({
    where: { rental_transaction_id: id },
    include: {
      user: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          email: true,
        },
      },
      product: {
        include: {
          owner: {
            select: {
              user_id: true,
              name: true,
              fullname: true,
              email: true,
            },
          },
        },
      },
    },
  });
};
