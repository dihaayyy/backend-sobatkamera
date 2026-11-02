import type { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";
import { getPagination, pageMeta } from "../utils/pagination.js";
import { BadRequestError, NotFoundError } from "../errors/AppError.js";
import { assertAccess, isSelfOrAdmin } from "../utils/access.js";
import { invalidateProductCache } from "./productCache.service.js";
import { createNotification } from "./notification.service.js";
import { userSummarySelect } from "./selects.js";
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

// Ulasan + penulisnya + produk & pemilik produk
const reviewDetailInclude = {
  user: { select: userSummarySelect },
  product: {
    select: {
      product_id: true,
      nama_kamera: true,
      owner: { select: userSummarySelect },
    },
  },
} satisfies Prisma.ReviewInclude;

// Produk yang diulas/menunggu ulasan, untuk halaman ulasan pembeli
const reviewedProductSelect = {
  product_id: true,
  nama_kamera: true,
  gambar: true,
  owner: {
    select: {
      ...userSummarySelect,
      store: { select: { nama_toko: true } },
    },
  },
} satisfies Prisma.ProductSelect;

const REVIEW_ORDER: Record<string, Prisma.ReviewOrderByWithRelationInput> = {
  newest: { created_at: "desc" },
  oldest: { created_at: "asc" },
  highest_rating: { rating: "desc" },
  lowest_rating: { rating: "asc" },
};

// Nilai sort_by yang tidak dikenal jatuh ke "newest".
const reviewOrderBy = (sortBy = "newest") =>
  Object.hasOwn(REVIEW_ORDER, sortBy) ? REVIEW_ORDER[sortBy] : REVIEW_ORDER.newest;

const ratingFilter = ({
  min_rating,
  max_rating,
}: ReviewFilters): Prisma.ReviewWhereInput => {
  if (!min_rating && !max_rating) return {};

  const rating: Prisma.IntFilter = {};
  if (min_rating) rating.gte = Number(min_rating);
  if (max_rating) rating.lte = Number(max_rating);
  return { rating };
};

// Cek keberadaan ulasan sebelum diubah/dihapus
const findReviewOrThrow = async (id: string) => {
  const review = await prisma.review.findUnique({ where: { review_id: id } });

  if (!review) {
    throw new NotFoundError("Review not found");
  }

  return review;
};

// Get all reviews with filtering
export const getAllReviews = async (filters: ReviewFilters = {}) => {
  const { currentPage, take, skip } = getPagination(filters.page, filters.limit);
  const where: Prisma.ReviewWhereInput = {
    ...(filters.product_id && { product_id: filters.product_id }),
    ...(filters.user_id && { user_id: filters.user_id }),
    ...ratingFilter(filters),
  };

  const [reviews, totalReviews] = await Promise.all([
    prisma.review.findMany({
      where,
      include: reviewDetailInclude,
      orderBy: reviewOrderBy(filters.sort_by),
      skip,
      take,
    }),
    prisma.review.count({ where }),
  ]);

  return {
    reviews,
    meta: pageMeta(totalReviews, currentPage, take),
  };
};

// Get reviews for a specific product
export const getProductReviews = async (
  productId: string,
  filters: ReviewFilters = {}
) => {
  const { currentPage, take, skip } = getPagination(filters.page, filters.limit);
  const where: Prisma.ReviewWhereInput = {
    product_id: productId,
    ...ratingFilter(filters),
  };

  const [reviews, totalReviews, averageRating] = await Promise.all([
    prisma.review.findMany({
      where,
      include: { user: { select: userSummarySelect } },
      orderBy: reviewOrderBy(filters.sort_by),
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
    meta: pageMeta(totalReviews, currentPage, take),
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
    include: reviewDetailInclude,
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
    select: { product_id: true, owner_id: true },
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
      include: reviewDetailInclude,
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
  const review = await findReviewOrThrow(id);

  // Check authorization (only review owner or admin can update)
  assertAccess(
    isSelfOrAdmin({ userId, role: userRole }, review.user_id),
    "Unauthorized to update this review"
  );

  const updatedReview = await prisma.review.update({
    where: { review_id: id },
    data: reviewData,
    include: reviewDetailInclude,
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
  const review = await findReviewOrThrow(id);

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
  const { currentPage, take, skip } = getPagination(filters.page, filters.limit);
  const where: Prisma.ReviewWhereInput = { user_id: userId };

  const [reviews, totalReviews] = await Promise.all([
    prisma.review.findMany({
      where,
      include: { product: { select: reviewedProductSelect } },
      orderBy: reviewOrderBy(filters.sort_by),
      skip,
      take,
    }),
    prisma.review.count({ where }),
  ]);

  return {
    reviews,
    meta: pageMeta(totalReviews, currentPage, take),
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

  const [rentals, sales] = await Promise.all([
    prisma.rentalTransaction.findMany({
      where,
      select: {
        rental_transaction_id: true,
        created_at: true,
        product: { select: reviewedProductSelect },
      },
      orderBy: { created_at: "desc" },
    }),
    prisma.saleTransaction.findMany({
      where,
      select: {
        sale_transaction_id: true,
        created_at: true,
        product: { select: reviewedProductSelect },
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
  const { currentPage, take, skip } = getPagination(filters.page, filters.limit);
  const where: Prisma.ReviewWhereInput = { product: { owner_id: ownerId } };

  const [reviews, totalReviews] = await Promise.all([
    prisma.review.findMany({
      where,
      include: {
        user: { select: userSummarySelect },
        product: { select: { product_id: true, nama_kamera: true } },
      },
      orderBy: reviewOrderBy(filters.sort_by),
      skip,
      take,
    }),
    prisma.review.count({ where }),
  ]);

  return {
    reviews,
    meta: pageMeta(totalReviews, currentPage, take),
  };
};
