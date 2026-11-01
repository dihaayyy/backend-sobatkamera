import { Prisma, type Product, type TransactionType } from "@prisma/client";
import prisma from "../config/prisma.js";
import {
  AppError,
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../errors/AppError.js";
import type {
  AddToCartInput,
  CheckoutCartInput,
  UpdateCartItemInput,
} from "../models/cart.model.js";
import { rentalAmountDue } from "../utils/payment.js";
import { invalidateProductCache } from "./productCache.service.js";
import { afterRentalCreated, assertRentable, insertRental } from "./rental.service.js";
import { afterSaleCreated, assertPurchasable, insertSale } from "./sale.service.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const cartProductSelect = {
  product_id: true,
  nama_kamera: true,
  gambar: true,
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
      store: { select: { nama_toko: true, kota: true } }, // null untuk penjual lama yang belum mengaktifkan toko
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

const assertModeAvailable = (
  product: Pick<
    Product,
    "status" | "harga_sewa_per_hari" | "harga_jual" | "stok_sewa" | "stok_jual"
  >,
  mode: TransactionType
) => {
  const isRental = mode === "sewa";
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

  assertModeAvailable(product, data.mode);

  const rentalDays = data.mode === "sewa" ? data.rental_days : null;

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

export const updateCartItem = async (
  id: string,
  userId: string,
  data: UpdateCartItemInput
) => {
  const item = await findCartItemForUser(id, userId);
  const mode = data.mode ?? item.mode;

  if (mode !== "sewa" && data.rental_days !== undefined) {
    throw new BadRequestError("Only rental items have rental days");
  }

  if (mode !== item.mode) {
    const product = await prisma.product.findUniqueOrThrow({
      where: { product_id: item.product_id },
    });
    assertModeAvailable(product, mode);
  }

  try {
    const updatedItem = await prisma.cartItem.update({
      where: { cart_item_id: id },
      data: {
        mode,
        rental_days: mode === "sewa" ? data.rental_days ?? item.rental_days ?? 1 : null,
      },
      include: { product: { select: cartProductSelect } },
    });

    return withPricing(updatedItem);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictError(
        mode === "sewa"
          ? "This product is already in your cart for rental"
          : "This product is already in your cart for purchase"
      );
    }
    throw error;
  }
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

const withProductName = async <T>(name: string, run: () => T | Promise<T>) => {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AppError) {
      throw new AppError(`${name}: ${error.message}`, error.statusCode);
    }
    throw error;
  }
};

export const checkoutCart = async (data: CheckoutCartInput, userId: string) => {
  const cartItemIds = data.items.map((item) => item.cart_item_id);
  const startDates = new Map(
    data.items.map((item) => [item.cart_item_id, item.tanggal_mulai])
  );

  const cartItems = await prisma.cartItem.findMany({
    where: { cart_item_id: { in: cartItemIds }, user_id: userId },
    include: { product: true },
  });

  if (cartItems.length !== cartItemIds.length) {
    throw new NotFoundError("Some cart items were not found. Please reload your cart");
  }

  for (const item of cartItems) {
    await withProductName(item.product.nama_kamera, () => {
      if (item.mode === "sewa") {
        assertRentable(item.product, userId);
        if (!startDates.get(item.cart_item_id)) {
          throw new BadRequestError("Start date is required for rental items");
        }
      } else {
        assertPurchasable(item.product, userId);
      }
    });
  }

  const hasPurchase = cartItems.some((item) => item.mode === "beli");
  if (hasPurchase && !data.shipping_address) {
    throw new BadRequestError("Shipping address is required for purchased items");
  }

  const ordered = [...cartItems].sort((a, b) =>
    a.product_id < b.product_id ? -1 : a.product_id > b.product_id ? 1 : 0
  );

  const { rentals, sales } = await prisma.$transaction(
    async (tx) => {
      const rentals: Awaited<ReturnType<typeof insertRental>>[] = [];
      const sales: Awaited<ReturnType<typeof insertSale>>[] = [];

      for (const item of ordered) {
        await withProductName(item.product.nama_kamera, async () => {
          if (item.mode === "sewa") {
            const start = new Date(startDates.get(item.cart_item_id)!);
            const end = new Date(start.getTime() + (item.rental_days ?? 1) * DAY_MS);
            rentals.push(
              await insertRental(tx, {
                product: item.product,
                userId,
                start,
                end,
                paymentMethod: data.payment_method,
              })
            );
          } else {
            sales.push(
              await insertSale(tx, {
                product: item.product,
                userId,
                paymentMethod: data.payment_method,
                shippingAddress: data.shipping_address,
              })
            );
          }
        });
      }

      await tx.cartItem.deleteMany({
        where: { cart_item_id: { in: cartItemIds }, user_id: userId },
      });

      return { rentals, sales };
    },
    { timeout: 15_000 }
  );

  for (const rental of rentals) await afterRentalCreated(rental);
  for (const sale of sales) await afterSaleCreated(sale);
  await invalidateProductCache(); // stok jual & jadwal sewa berubah

  const totalDue =
    rentals.reduce((sum, rental) => sum + Number(rentalAmountDue(rental)), 0) +
    sales.reduce((sum, sale) => sum + Number(sale.total_harga), 0);

  return { rentals, sales, total_due: totalDue };
};
