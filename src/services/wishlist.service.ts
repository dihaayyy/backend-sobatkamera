import prisma from "../config/prisma.js";
import { getPagination } from "../utils/pagination.js";
import { NotFoundError } from "../errors/AppError.js";

const wishlistInclude = {
  product: {
    select: {
      product_id: true,
      nama_kamera: true,
      gambar: true,
      kategori: true,
      harga_sewa_per_hari: true,
      harga_jual: true,
      stok_sewa: true,
      stok_jual: true,
      status: true,
      owner: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          store: { select: { nama_toko: true, kota: true } },
        },
      },
      // Rata-rata rating di kartu produk
      reviews: { select: { rating: true } },
    },
  },
};

// Get the user's wishlist
export const getWishlist = async (
  userId: string,
  filters: { page?: number | string; limit?: number | string } = {}
) => {
  const { page = 1, limit = 20 } = filters;
  const { currentPage, take, skip } = getPagination(page, limit);
  const where = { user_id: userId };

  const [items, total] = await Promise.all([
    prisma.wishlistItem.findMany({
      where,
      include: wishlistInclude,
      orderBy: { created_at: "desc" },
      skip,
      take,
    }),
    prisma.wishlistItem.count({ where }),
  ]);

  return {
    items,
    meta: {
      total,
      page: currentPage,
      limit: take,
      totalPages: Math.ceil(total / take),
    },
  };
};

// Add a product to the wishlist (idempotent)
export const addToWishlist = async (productId: string, userId: string) => {
  const product = await prisma.product.findUnique({
    where: { product_id: productId },
  });

  if (!product) {
    throw new NotFoundError("Product not found");
  }

  return prisma.wishlistItem.upsert({
    where: { user_id_product_id: { user_id: userId, product_id: productId } },
    create: { user_id: userId, product_id: productId },
    update: {},
    include: wishlistInclude,
  });
};

// Remove a product from the wishlist
export const removeFromWishlist = async (productId: string, userId: string) => {
  const result = await prisma.wishlistItem.deleteMany({
    where: { user_id: userId, product_id: productId },
  });

  if (result.count === 0) {
    throw new NotFoundError("Product is not in wishlist");
  }
};

export const getWishlistProductIds = async (userId: string) => {
  const items = await prisma.wishlistItem.findMany({
    where: { user_id: userId },
    select: { product_id: true },
  });
  return items.map((item) => item.product_id);
};

// Check whether a product is in the user's wishlist (untuk tombol hati di halaman produk)
export const isInWishlist = async (productId: string, userId: string) => {
  const item = await prisma.wishlistItem.findUnique({
    where: { user_id_product_id: { user_id: userId, product_id: productId } },
  });

  return { product_id: productId, in_wishlist: Boolean(item) };
};
