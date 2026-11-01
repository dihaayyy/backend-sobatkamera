import type { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";
import { getPagination } from "../utils/pagination.js";
import { BadRequestError, NotFoundError } from "../errors/AppError.js";
import { assertAccess, isSelfOrAdmin } from "../utils/access.js";
import { invalidateProductCache } from "./productCache.service.js";
import { createNotification } from "./notification.service.js";
import type {
  CreateReviewInput,
  UpdateReviewInput,
} from "../models/review.model.js";

export interface ReviewFilters {
  page?: number | string;
  limit?: number | string;
  product_id?: string;
  user_id?: string;
  min_rating?: string;
  max_rating?: string;
  sort_by?: string;
}

// Get all reviews with filtering
export const getAllReviews = async (filters: ReviewFilters = {}) => {
  const {
    page = 1,
    limit = 10,
    product_id,
    user_id,
    min_rating,
    max_rating,
    sort_by = "newest",
  } = filters;

  const { currentPage, take, skip } = getPagination(page, limit);
  const where: Prisma.ReviewWhereInput = {};

  // Filter by product
  if (product_id) {
    where.product_id = product_id;
  }

  // Filter by user
  if (user_id) {
    where.user_id = user_id;
  }

  // Filter by rating range
  if (min_rating || max_rating) {
    const rating: Prisma.IntFilter = {};
    if (min_rating) rating.gte = Number(min_rating);
    if (max_rating) rating.lte = Number(max_rating);
    where.rating = rating;
  }

  // Determine sorting
  let orderBy: Prisma.ReviewOrderByWithRelationInput = { created_at: "desc" }; // default newest
  switch (sort_by) {
    case "oldest":
      orderBy = { created_at: "asc" };
      break;
    case "highest_rating":
      orderBy = { rating: "desc" };
      break;
    case "lowest_rating":
      orderBy = { rating: "asc" };
      break;
    default:
      orderBy = { created_at: "desc" };
  }

  const [reviews, totalReviews] = await Promise.all([
    prisma.review.findMany({
      where,
      include: {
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
            owner: {
              select: {
                user_id: true,
                name: true,
                fullname: true,
              },
            },
          },
        },
      },
      orderBy,
      skip,
      take,
    }),
    prisma.review.count({ where }),
  ]);

  return {
    reviews,
    meta: {
      total: totalReviews,
      page: currentPage,
      limit: take,
      totalPages: Math.ceil(totalReviews / take),
    },
  };
};

// Get reviews for a specific product
export const getProductReviews = async (
  productId: string,
  filters: ReviewFilters = {}
) => {
  const {
    page = 1,
    limit = 10,
    min_rating,
    max_rating,
    sort_by = "newest",
  } = filters;

  const { currentPage, take, skip } = getPagination(page, limit);
  const where: Prisma.ReviewWhereInput = { product_id: productId };

  // Filter by rating range
  if (min_rating || max_rating) {
    const rating: Prisma.IntFilter = {};
    if (min_rating) rating.gte = Number(min_rating);
    if (max_rating) rating.lte = Number(max_rating);
    where.rating = rating;
  }

  // Determine sorting
  let orderBy: Prisma.ReviewOrderByWithRelationInput = { created_at: "desc" };
  switch (sort_by) {
    case "oldest":
      orderBy = { created_at: "asc" };
      break;
    case "highest_rating":
      orderBy = { rating: "desc" };
      break;
    case "lowest_rating":
      orderBy = { rating: "asc" };
      break;
    default:
      orderBy = { created_at: "desc" };
  }

  const [reviews, totalReviews, averageRating] = await Promise.all([
    prisma.review.findMany({
      where,
      include: {
        user: {
          select: {
            user_id: true,
            name: true,
            fullname: true,
          },
        },
      },
      orderBy,
      skip,
      take,
    }),
    prisma.review.count({ where }),
    prisma.review.aggregate({
      where: { product_id: productId },
      _avg: { rating: true },
      _count: { rating: true },
    }),
  ]);

  return {
    reviews,
    meta: {
      total: totalReviews,
      page: currentPage,
      limit: take,
      totalPages: Math.ceil(totalReviews / take),
    },
    statistics: {
      average_rating: averageRating._avg.rating
        ? Number(averageRating._avg.rating.toFixed(1))
        : 0,
      total_reviews: averageRating._count.rating,
    },
  };
};

// Get review by ID
export const getReviewById = async (id: string) => {
  const review = await prisma.review.findUnique({
    where: { review_id: id },
    include: {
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
          owner: {
            select: {
              user_id: true,
              name: true,
              fullname: true,
            },
          },
        },
      },
    },
  });

  if (!review) {
    throw new NotFoundError("Review not found");
  }

  return review;
};

// Create new review
export const createReview = async (
  reviewData: CreateReviewInput,
  userId: string
) => {
  // Check if product exists
  const product = await prisma.product.findUnique({
    where: { product_id: reviewData.product_id },
    include: { owner: true },
  });

  if (!product) {
    throw new NotFoundError("Product not found");
  }

  // Check if user is trying to review their own product
  if (product.owner_id === userId) {
    throw new BadRequestError("You cannot review your own product");
  }

  // Check if user has already reviewed this product
  const existingReview = await prisma.review.findUnique({
    where: {
      user_id_product_id: {
        user_id: userId,
        product_id: reviewData.product_id,
      },
    },
  });

  if (existingReview) {
    throw new BadRequestError("You have already reviewed this product");
  }

  const completed = { user_id: userId, product_id: reviewData.product_id, status: "completed" as const };
  const [rental, sale] = await Promise.all([
    prisma.rentalTransaction.findFirst({ where: completed, select: { rental_transaction_id: true } }),
    prisma.saleTransaction.findFirst({ where: completed, select: { sale_transaction_id: true } }),
  ]);

  if (!rental && !sale) {
    throw new BadRequestError(
      "You can only review products you have purchased or rented"
    );
  }

  const review = await prisma.$transaction(async (tx) => {
    const created = await tx.review.create({
      data: {
        product_id: reviewData.product_id,
        user_id: userId,
        rating: reviewData.rating,
        comment: reviewData.comment || null,
      },
      include: {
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
            owner: {
              select: {
                user_id: true,
                name: true,
                fullname: true,
              },
            },
          },
        },
      },
    });

    // Notifikasi untuk penjual
    await createNotification(
      {
        user_id: product.owner_id,
        product_id: product.product_id,
        type: "review_received",
        transaction_type: rental ? "sewa" : "beli",
        rating: created.rating,
        ...(created.comment && { note: created.comment.slice(0, 200) }),
      },
      tx
    );

    return created;
  });

  await invalidateProductCache(); // ulasan tampil di daftar & detail produk

  return review;
};

// Update existing review
export const updateReview = async (
  id: string,
  reviewData: UpdateReviewInput,
  userId: string,
  userRole: string
) => {
  // Check if review exists
  const review = await prisma.review.findUnique({
    where: { review_id: id },
    include: { user: true, product: true },
  });

  if (!review) {
    throw new NotFoundError("Review not found");
  }

  // Check authorization (only review owner or admin can update)
  assertAccess(
    isSelfOrAdmin({ userId, role: userRole }, review.user_id),
    "Unauthorized to update this review"
  );

  const updatedReview = await prisma.review.update({
    where: { review_id: id },
    data: reviewData,
    include: {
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
          owner: {
            select: {
              user_id: true,
              name: true,
              fullname: true,
            },
          },
        },
      },
    },
  });

  await invalidateProductCache(); // ulasan tampil di daftar & detail produk

  return updatedReview;
};

// Delete review
export const deleteReview = async (
  id: string,
  userId: string,
  userRole: string
) => {
  // Check if review exists
  const review = await prisma.review.findUnique({
    where: { review_id: id },
    include: { user: true, product: true },
  });

  if (!review) {
    throw new NotFoundError("Review not found");
  }

  // Check authorization (only review owner or admin can delete)
  assertAccess(
    isSelfOrAdmin({ userId, role: userRole }, review.user_id),
    "Unauthorized to delete this review"
  );

  await prisma.review.delete({
    where: { review_id: id },
  });

  await invalidateProductCache(); // ulasan tampil di daftar & detail produk

  return true;
};

// Get user's reviews
export const getUserReviews = async (
  userId: string,
  filters: ReviewFilters = {}
) => {
  const { page = 1, limit = 10, sort_by = "newest" } = filters;
  const { currentPage, take, skip } = getPagination(page, limit);
  const where: Prisma.ReviewWhereInput = { user_id: userId };

  // Determine sorting
  let orderBy: Prisma.ReviewOrderByWithRelationInput = { created_at: "desc" };
  switch (sort_by) {
    case "oldest":
      orderBy = { created_at: "asc" };
      break;
    case "highest_rating":
      orderBy = { rating: "desc" };
      break;
    case "lowest_rating":
      orderBy = { rating: "asc" };
      break;
    default:
      orderBy = { created_at: "desc" };
  }

  const [reviews, totalReviews] = await Promise.all([
    prisma.review.findMany({
      where,
      include: {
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
      },
      orderBy,
      skip,
      take,
    }),
    prisma.review.count({ where }),
  ]);

  return {
    reviews,
    meta: {
      total: totalReviews,
      page: currentPage,
      limit: take,
      totalPages: Math.ceil(totalReviews / take),
    },
  };
};

// Get completed rentals/purchases whose product the user has not reviewed yet
export const getPendingReviews = async (userId: string) => {
  const where = {
    user_id: userId,
    status: "completed" as const,
    product: {
      owner_id: { not: userId },
      reviews: { none: { user_id: userId } },
    },
  };
  const productSelect = {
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
  };

  const [rentals, sales] = await Promise.all([
    prisma.rentalTransaction.findMany({
      where,
      select: {
        rental_transaction_id: true,
        created_at: true,
        product: { select: productSelect },
      },
      orderBy: { created_at: "desc" },
    }),
    prisma.saleTransaction.findMany({
      where,
      select: {
        sale_transaction_id: true,
        created_at: true,
        product: { select: productSelect },
      },
      orderBy: { created_at: "desc" },
    }),
  ]);

  // Satu review per produk, jadi ambil transaksi terbaru untuk tiap produk
  const pending = new Map<
    string,
    {
      product: (typeof rentals)[number]["product"];
      transaction_type: "sewa" | "beli";
      transaction_id: string;
      transaction_date: Date;
    }
  >();

  const candidates = [
    ...rentals.map((rental) => ({
      product: rental.product,
      transaction_type: "sewa" as const,
      transaction_id: rental.rental_transaction_id,
      transaction_date: rental.created_at,
    })),
    ...sales.map((sale) => ({
      product: sale.product,
      transaction_type: "beli" as const,
      transaction_id: sale.sale_transaction_id,
      transaction_date: sale.created_at,
    })),
  ].sort((a, b) => b.transaction_date.getTime() - a.transaction_date.getTime());

  for (const candidate of candidates) {
    if (!pending.has(candidate.product.product_id)) {
      pending.set(candidate.product.product_id, candidate);
    }
  }

  return [...pending.values()];
};

// Get reviews for products owned by user
export const getOwnerProductReviews = async (
  ownerId: string,
  filters: ReviewFilters = {}
) => {
  const { page = 1, limit = 10, sort_by = "newest" } = filters;
  const { currentPage, take, skip } = getPagination(page, limit);

  const where: Prisma.ReviewWhereInput = {
    product: {
      owner_id: ownerId,
    },
  };

  // Determine sorting
  let orderBy: Prisma.ReviewOrderByWithRelationInput = { created_at: "desc" };
  switch (sort_by) {
    case "oldest":
      orderBy = { created_at: "asc" };
      break;
    case "highest_rating":
      orderBy = { rating: "desc" };
      break;
    case "lowest_rating":
      orderBy = { rating: "asc" };
      break;
    default:
      orderBy = { created_at: "desc" };
  }

  const [reviews, totalReviews] = await Promise.all([
    prisma.review.findMany({
      where,
      include: {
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
          },
        },
      },
      orderBy,
      skip,
      take,
    }),
    prisma.review.count({ where }),
  ]);

  return {
    reviews,
    meta: {
      total: totalReviews,
      page: currentPage,
      limit: take,
      totalPages: Math.ceil(totalReviews / take),
    },
  };
};
