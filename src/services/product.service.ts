import type { Prisma, ProductVerificationStatus } from "@prisma/client";
import prisma from "../config/prisma.js";
import { getPagination } from "../utils/pagination.js";
import { NotFoundError } from "../errors/AppError.js";
import type { AuthUser } from "../types/express.js";
import { assertAccess, canManageProduct } from "../utils/access.js";
import {
  getCachedProducts,
  hashCacheKey,
  invalidateProductCache,
} from "./productCache.service.js";
import { assertActiveStore, storeSummarySelect } from "./store.service.js";

export interface ProductFilters {
  page?: number | string;
  limit?: number | string;
  search?: string;
  kategori?: string;
  kota?: string;
  min_price_sewa?: string;
  max_price_sewa?: string;
  min_price_jual?: string;
  max_price_jual?: string;
  status?: string;
  owner_id?: string;
}

export interface CreateProductData {
  nama_kamera: string;
  deskripsi?: string;
  kategori?: string;
  gambar?: string;
  kota?: string;
  stok_sewa: number;
  stok_jual: number;
  harga_sewa_per_hari: number | null;
  harga_jual: number | null;
  owner_id: string;
}

// Get all products with filtering
// Non-admin viewers only see published products
export const getAllProducts = async (
  filters: ProductFilters = {},
  viewer?: AuthUser
) => {
  const {
    page = 1,
    limit = 10,
    search,
    kategori,
    kota,
    min_price_sewa,
    max_price_sewa,
    min_price_jual,
    max_price_jual,
    status,
    owner_id,
  } = filters;

  const { currentPage, take, skip } = getPagination(page, limit);
  const where: Prisma.ProductWhereInput = {};

  // Search by camera name or description
  if (search) {
    where.OR = [
      { nama_kamera: { contains: search, mode: "insensitive" } },
      { deskripsi: { contains: search, mode: "insensitive" } },
    ];
  }

  // Filter by category
  if (kategori) {
    where.kategori = { equals: kategori, mode: "insensitive" };
  }

  // Filter by city
  if (kota) {
    where.kota = { equals: kota, mode: "insensitive" };
  }

  // Filter by rental price range
  if (min_price_sewa || max_price_sewa) {
    const hargaSewa: Prisma.DecimalNullableFilter = {};
    if (min_price_sewa) hargaSewa.gte = Number(min_price_sewa);
    if (max_price_sewa) hargaSewa.lte = Number(max_price_sewa);
    where.harga_sewa_per_hari = hargaSewa;
  }

  // Filter by sale price range
  if (min_price_jual || max_price_jual) {
    const hargaJual: Prisma.DecimalNullableFilter = {};
    if (min_price_jual) hargaJual.gte = Number(min_price_jual);
    if (max_price_jual) hargaJual.lte = Number(max_price_jual);
    where.harga_jual = hargaJual;
  }

  // Filter by status (only admin can see non-published products)
  if (viewer?.role !== "ADMIN") {
    where.status = "published";
  } else if (status) {
    where.status = status as ProductVerificationStatus;
  }

  // Filter by owner
  if (owner_id) {
    where.owner_id = owner_id;
  }

  // Kunci cache dari query akhir, jadi tampilan admin & publik otomatis terpisah
  const cacheKey = `list:${hashCacheKey({ where, skip, take })}`;
  const [products, totalProducts] = await getCachedProducts(cacheKey, () =>
    Promise.all([
      prisma.product.findMany({
        where,
        include: {
          owner: {
            select: {
              user_id: true,
              name: true,
              fullname: true,
              store: { select: storeSummarySelect },
            },
          },
          reviews: {
            select: {
              review_id: true,
              rating: true,
              comment: true,
              created_at: true,
              user: {
                select: {
                  name: true,
                  fullname: true,
                },
              },
            },
          },
        },
        orderBy: { created_at: "desc" },
        skip,
        take,
      }),
      prisma.product.count({ where }),
    ])
  );

  return {
    products,
    meta: {
      total: totalProducts,
      page: currentPage,
      limit: take,
      totalPages: Math.ceil(totalProducts / take),
    },
  };
};

const loadProductDetail = (id: string) =>
  prisma.product.findUnique({
    where: { product_id: id },
    include: {
      owner: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          store: { select: storeSummarySelect },
        },
      },
      reviews: {
        include: {
          user: {
            select: {
              name: true,
              fullname: true,
            },
          },
        },
        orderBy: { created_at: "desc" },
      },
      rentalTransactions: {
        select: {
          rental_transaction_id: true,
          tanggal_mulai: true,
          tanggal_selesai: true,
          status: true,
        },
      },
      saleTransactions: {
        select: {
          sale_transaction_id: true,
          status: true,
          created_at: true,
        },
      },
    },
  });

// Get product by ID
// Non-published products are only visible to their owner or an admin
export const getProductById = async (id: string, viewer?: AuthUser) => {
  // Yang di-cache data mentahnya; cek visibilitas di bawah tetap per viewer
  const product = await getCachedProducts(`detail:${id}`, () =>
    loadProductDetail(id)
  );

  const canViewUnpublished =
    viewer !== undefined && product !== null && canManageProduct(viewer, product);

  if (!product || (product.status !== "published" && !canViewUnpublished)) {
    throw new NotFoundError("Product not found");
  }

  return product;
};

// Create new product
export const createProduct = async (productData: CreateProductData) => {
  // Validate owner exists
  const owner = await prisma.user.findUnique({
    where: { user_id: productData.owner_id },
  });

  if (!owner) {
    throw new NotFoundError("Owner not found");
  }

  // Hanya penjual dengan toko aktif yang boleh menambah produk
  await assertActiveStore(productData.owner_id);

  const product = await prisma.product.create({
    data: {
      nama_kamera: productData.nama_kamera,
      deskripsi: productData.deskripsi,
      kategori: productData.kategori,
      gambar: productData.gambar,
      kota: productData.kota,
      stok_sewa: productData.stok_sewa,
      stok_jual: productData.stok_jual,
      harga_sewa_per_hari: productData.harga_sewa_per_hari,
      harga_jual: productData.harga_jual,
      owner_id: productData.owner_id,
      status: "pending_verification", // Default status
    },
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
  });

  // Belum tayang untuk publik, tapi daftar milik admin ikut berubah
  await invalidateProductCache();

  return product;
};

// Update existing product
export const updateProduct = async (
  id: string,
  productData: Prisma.ProductUpdateInput,
  userId: string,
  userRole: string
) => {
  // Check if product exists
  const product = await prisma.product.findUnique({
    where: { product_id: id },
    include: { owner: true },
  });

  if (!product) {
    throw new NotFoundError("Product not found");
  }

  // Check authorization (owner or admin can update)
  assertAccess(
    canManageProduct({ userId, role: userRole }, product),
    "Unauthorized to update this product"
  );

  const updatedProduct = await prisma.product.update({
    where: { product_id: id },
    data: productData,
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
  });

  await invalidateProductCache();

  return updatedProduct;
};

// Delete product
export const deleteProduct = async (
  id: string,
  userId: string,
  userRole: string
) => {
  // Check if product exists
  const product = await prisma.product.findUnique({
    where: { product_id: id },
    include: { owner: true },
  });

  if (!product) {
    throw new NotFoundError("Product not found");
  }

  // Check authorization (owner or admin can delete)
  assertAccess(
    canManageProduct({ userId, role: userRole }, product),
    "Unauthorized to delete this product"
  );

  await prisma.product.delete({
    where: { product_id: id },
  });

  await invalidateProductCache();

  return true;
};

// Get products by owner
export const getProductsByOwner = async (
  ownerId: string,
  filters: ProductFilters = {}
) => {
  const { page = 1, limit = 10, status } = filters;
  const { currentPage, take, skip } = getPagination(page, limit);
  const where: Prisma.ProductWhereInput = { owner_id: ownerId };

  if (status) {
    where.status = status as ProductVerificationStatus;
  }

  const [products, totalProducts] = await Promise.all([
    prisma.product.findMany({
      where,
      include: {
        reviews: {
          select: {
            rating: true,
          },
        },
      },
      orderBy: { created_at: "desc" },
      skip,
      take,
    }),
    prisma.product.count({ where }),
  ]);

  return {
    products,
    meta: {
      total: totalProducts,
      page: currentPage,
      limit: take,
      totalPages: Math.ceil(totalProducts / take),
    },
  };
};

// Admin function to update product status
export const updateProductStatus = async (
  id: string,
  status: ProductVerificationStatus
) => {
  const product = await prisma.product.findUnique({
    where: { product_id: id },
  });

  if (!product) {
    throw new NotFoundError("Product not found");
  }

  const updatedProduct = await prisma.product.update({
    where: { product_id: id },
    data: { status },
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
  });

  await invalidateProductCache();

  return updatedProduct;
};
