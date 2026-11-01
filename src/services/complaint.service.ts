import type { ComplaintStatus, Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";
import { getPagination } from "../utils/pagination.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../errors/AppError.js";
import { assertAccess, canManageProduct } from "../utils/access.js";
import { createNotification } from "./notification.service.js";
import type {
  CreateComplaintInput,
  UpdateComplaintStatusInput,
} from "../models/complaint.model.js";

export interface ComplaintFilters {
  page?: number | string;
  limit?: number | string;
  status?: string;
}

const complaintInclude = {
  user: {
    select: {
      user_id: true,
      name: true,
      fullname: true,
    },
  },
  product: {
    select: {
      product_id: true,
      nama_kamera: true,
      gambar: true,
      owner: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          store: { select: { nama_toko: true } },
        },
      },
    },
  },
  rentalTransaction: {
    select: {
      rental_transaction_id: true,
      tanggal_mulai: true,
      tanggal_selesai: true,
      status: true,
      fulfillment_status: true,
    },
  },
  saleTransaction: {
    select: {
      sale_transaction_id: true,
      status: true,
      fulfillment_status: true,
    },
  },
} satisfies Prisma.ComplaintInclude;

const paginate = async (
  where: Prisma.ComplaintWhereInput,
  filters: ComplaintFilters
) => {
  const { page = 1, limit = 10, status } = filters;
  const { currentPage, take, skip } = getPagination(page, limit);
  if (status) where.status = status as ComplaintStatus;

  const [complaints, total] = await Promise.all([
    prisma.complaint.findMany({
      where,
      include: complaintInclude,
      orderBy: { updated_at: "desc" },
      skip,
      take,
    }),
    prisma.complaint.count({ where }),
  ]);

  return {
    complaints,
    meta: {
      total,
      page: currentPage,
      limit: take,
      totalPages: Math.ceil(total / take),
    },
  };
};

// Create a complaint for a rental or sale transaction (oleh penyewa/pembeli)
export const createComplaint = async (
  data: CreateComplaintInput,
  userId: string
) => {
  const transaction = data.rental_transaction_id
    ? await prisma.rentalTransaction.findUnique({
        where: { rental_transaction_id: data.rental_transaction_id },
      })
    : await prisma.saleTransaction.findUnique({
        where: { sale_transaction_id: data.sale_transaction_id },
      });

  if (!transaction) {
    throw new NotFoundError("Transaction not found");
  }

  if (transaction.user_id !== userId) {
    throw new ForbiddenError("You can only complain about your own transactions");
  }

  if (transaction.status === "pending" || transaction.status === "cancelled") {
    throw new BadRequestError("Only confirmed or completed transactions can be complained about");
  }

  const transactionWhere = data.rental_transaction_id
    ? { rental_transaction_id: data.rental_transaction_id }
    : { sale_transaction_id: data.sale_transaction_id };

  const openComplaint = await prisma.complaint.findFirst({
    where: { ...transactionWhere, status: { not: "selesai" } },
  });

  if (openComplaint) {
    throw new BadRequestError("An open complaint already exists for this transaction");
  }

  return prisma.$transaction(async (tx) => {
    const complaint = await tx.complaint.create({
      data: {
        ...transactionWhere,
        user_id: userId,
        product_id: transaction.product_id,
        issue: data.issue,
        description: data.description || null,
      },
      include: complaintInclude,
    });

    // Notifikasi si penjual
    await createNotification(
      {
        user_id: complaint.product.owner.user_id,
        product_id: complaint.product_id,
        type: "complaint_received",
        transaction_type: data.rental_transaction_id ? "sewa" : "beli",
        note: complaint.issue.slice(0, 200),
        ...transactionWhere,
      },
      tx
    );

    return complaint;
  });
};

// Get complaints submitted by the user
export const getUserComplaints = (userId: string, filters: ComplaintFilters = {}) =>
  paginate({ user_id: userId }, filters);

// Get complaints for the owner's products
export const getOwnerComplaints = (ownerId: string, filters: ComplaintFilters = {}) =>
  paginate({ product: { owner_id: ownerId } }, filters);

// Get all complaints (Admin only)
export const getAllComplaints = (filters: ComplaintFilters = {}) =>
  paginate({}, filters);

// Get complaint by ID; pelapor yang membuka akan menandai pembaruan sebagai terbaca
export const getComplaintById = async (
  id: string,
  userId: string,
  userRole: string
) => {
  const complaint = await prisma.complaint.findUnique({
    where: { complaint_id: id },
    include: complaintInclude,
  });

  if (!complaint) {
    throw new NotFoundError("Complaint not found");
  }

  // Pelapor, pemilik produk, atau admin
  const isComplainant = complaint.user_id === userId;
  assertAccess(
    isComplainant ||
      canManageProduct(
        { userId, role: userRole },
        { owner_id: complaint.product.owner.user_id }
      ),
    "Unauthorized to view this complaint"
  );

  if (isComplainant && complaint.has_unread_update) {
    await prisma.complaint.update({
      where: { complaint_id: id },
      data: { has_unread_update: false },
    });
    complaint.has_unread_update = false;
  }

  return complaint;
};

// Update complaint status and response (Owner/Admin only)
export const updateComplaintStatus = async (
  id: string,
  data: UpdateComplaintStatusInput,
  userId: string,
  userRole: string
) => {
  const complaint = await prisma.complaint.findUnique({
    where: { complaint_id: id },
    include: { product: true },
  });

  if (!complaint) {
    throw new NotFoundError("Complaint not found");
  }

  assertAccess(
    canManageProduct({ userId, role: userRole }, complaint.product),
    "Unauthorized to update this complaint"
  );

  return prisma.complaint.update({
    where: { complaint_id: id },
    data: {
      status: data.status,
      ...(data.response !== undefined && { response: data.response }),
      has_unread_update: true,
    },
    include: complaintInclude,
  });
};
