import type { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";
import { BadRequestError, NotFoundError } from "../errors/AppError.js";
import type { AddToCartInput } from "../models/cart.model.js";

const cartProductSelect = {
  product_id: true,
  nama_kamera: true,
  gambar: true,
  kota: true,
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
    },
  },
} satisfies Prisma.ProductSelect;

type CartItemWithProduct = Prisma.CartItemGetPayload<{
  include: { product: { select: typeof cartProductSelect } };
}>;

// Tambahkan harga satuan, subtotal, dan ketersediaan ke setiap item
const withPricing = (item: CartItemWithProduct) => {
  const isRental = item.mode === "sewa";
  const price = Number(
    (isRental ? item.product.harga_sewa_per_hari : item.product.harga_jual) ?? 0
  );
  const stock = isRental ? item.product.stok_sewa : item.product.stok_jual;

  return {
    ...item,
    price,
    subtotal: isRental ? price * (item.rental_days ?? 1) : price,
    is_available: item.product.status === "published" && stock > 0 && price > 0,
  };
};

const findCartItemForUser = async (id: string, userId: string) => {
  const item = await prisma.cartItem.findUnique({
    where: { cart_item_id: id },
  });

  if (!item || item.user_id !== userId) {
    throw new NotFoundError("Cart item not found");
  }

  return item;
};

// Get the user's cart
export const getCart = async (userId: string) => {
  const items = await prisma.cartItem.findMany({
    where: { user_id: userId },
    include: { product: { select: cartProductSelect } },
    orderBy: { created_at: "desc" },
  });

  const pricedItems = items.map(withPricing);

  return {
    items: pricedItems,
    total_items: pricedItems.length,
    // Subtotal hanya dari item yang masih bisa dipesan
    subtotal: pricedItems
      .filter((item) => item.is_available)
      .reduce((sum, item) => sum + item.subtotal, 0),
  };
};

// Add a product to the cart (produk & mode yang sama akan diperbarui, bukan diduplikasi)
export const addToCart = async (data: AddToCartInput, userId: string) => {
  const product = await prisma.product.findUnique({
    where: { product_id: data.product_id },
  });

  if (!product) {
    throw new NotFoundError("Product not found");
  }

  if (product.owner_id === userId) {
    throw new BadRequestError("You cannot add your own product to the cart");
  }

  const isRental = data.mode === "sewa";
  const price = isRental ? product.harga_sewa_per_hari : product.harga_jual;
  const stock = isRental ? product.stok_sewa : product.stok_jual;

  if (product.status !== "published" || !price) {
    throw new BadRequestError(
      isRental ? "Product is not available for rental" : "Product is not available for sale"
    );
  }

  if (stock <= 0) {
    throw new BadRequestError("Product is out of stock");
  }

  const rentalDays = isRental ? data.rental_days : null;

  const item = await prisma.cartItem.upsert({
    where: {
      user_id_product_id_mode: {
        user_id: userId,
        product_id: data.product_id,
        mode: data.mode,
      },
    },
    create: {
      user_id: userId,
      product_id: data.product_id,
      mode: data.mode,
      rental_days: rentalDays,
    },
    update: { rental_days: rentalDays },
    include: { product: { select: cartProductSelect } },
  });

  return withPricing(item);
};

// Update rental days of a cart item
export const updateCartItem = async (
  id: string,
  userId: string,
  rentalDays: number
) => {
  const item = await findCartItemForUser(id, userId);

  if (item.mode !== "sewa") {
    throw new BadRequestError("Only rental items have rental days");
  }

  const updatedItem = await prisma.cartItem.update({
    where: { cart_item_id: id },
    data: { rental_days: rentalDays },
    include: { product: { select: cartProductSelect } },
  });

  return withPricing(updatedItem);
};

// Remove an item from the cart
export const removeCartItem = async (id: string, userId: string) => {
  await findCartItemForUser(id, userId);
  await prisma.cartItem.delete({ where: { cart_item_id: id } });
};

// Clear the user's cart
export const clearCart = async (userId: string) => {
  const result = await prisma.cartItem.deleteMany({
    where: { user_id: userId },
  });

  return { deleted: result.count };
};
