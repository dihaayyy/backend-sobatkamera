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
import { rentalReach, type Coordinates } from "../utils/geo.js";
import {
  PAY_AT_STORE_METHOD,
  isCodCourier,
  isOnlinePayment,
  rentalAmountDue,
} from "../utils/payment.js";
import {
  insertShipment,
  planCourierPackages,
  shippingStoreSelect,
} from "./shipping.service.js";
import {
  assertPaymentMethodAvailable,
  createPaymentForOrders,
  startOnlinePayment,
} from "./payment.service.js";
import { invalidateProductCache } from "./productCache.service.js";
import {
  afterRentalCreated,
  assertInRentalRange,
  assertRentable,
  insertRental,
  storeLocationSelect,
} from "./rental.service.js";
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

      store: { select: { nama_toko: true, slug: true, kota: true, ...storeLocationSelect } }, // null untuk penjual lama yang belum mengaktifkan toko
    },
  },
} satisfies Prisma.ProductSelect;

type CartItemWithProduct = Prisma.CartItemGetPayload<{
  include: { product: { select: typeof cartProductSelect } };
}>;

// Jangkauan sewa toko dari lokasi pembeli - null kalau toko tidak membatasi jangkauan.
const rentalReachOf = (item: CartItemWithProduct, buyer?: Coordinates) => {
  const store = item.product.owner.store;
  if (!store || store.latitude === null || store.longitude === null) return null;
  return { radius_km: store.radius_sewa_km, ...rentalReach(store, buyer) };
};

// Tambahkan harga satuan, subtotal, ketersediaan, dan jangkauan sewa ke setiap item
const withPricing = (item: CartItemWithProduct, buyer?: Coordinates) => {
  const isRental = item.mode === "sewa";
  const price = Number(
    (isRental ? item.product.harga_sewa_per_hari : item.product.harga_jual) ?? 0
  );
  const stock = isRental ? item.product.stok_sewa : item.product.stok_jual;
  const quantity = isRental ? 1 : item.quantity;

  return {
    ...item,
    quantity,
    price,
    price_at_add: item.price_at_add === null ? null : Number(item.price_at_add),
    subtotal: isRental ? price * (item.rental_days ?? 1) : price * quantity,
    stock,
    is_available: item.product.status === "published" && stock > 0 && price > 0,
    exceeds_stock: !isRental && quantity > stock,
    rental_reach: rentalReachOf(item, buyer),
  };
};

const assertQuantityInStock = (quantity: number, stock: number, inCart = 0) => {
  if (quantity > stock) {
    throw new AppError(stock > 0 ? `Only ${stock} left in stock` : "Product is out of stock", 400, {
      code: "insufficient_stock",
      stock,
      in_cart: inCart,
      requested: quantity - inCart,
    });
  }
};

const modePrice = (
  product: Pick<Product, "harga_sewa_per_hari" | "harga_jual">,
  mode: TransactionType
) => (mode === "sewa" ? product.harga_sewa_per_hari : product.harga_jual);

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
export const getCart = async (userId: string, buyer?: Coordinates) => {
  const items = await prisma.cartItem.findMany({
    where: { user_id: userId },
    include: { product: { select: cartProductSelect } },
    orderBy: { created_at: "desc" },
  });

  const pricedItems = items.map((item) => withPricing(item, buyer));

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
  const priceAtAdd = modePrice(product, data.mode);
  const key = {
    user_id_product_id_mode: { user_id: userId, product_id: data.product_id, mode: data.mode },
  };

  let quantity = 1;
  if (data.mode === "beli") {
    const existing = await prisma.cartItem.findUnique({ where: key, select: { quantity: true } });
    const inCart = data.replace_quantity ? 0 : existing?.quantity ?? 0;
    quantity = inCart + (data.quantity ?? 1);
    assertQuantityInStock(quantity, product.stok_jual, inCart);
  }

  const item = await prisma.cartItem.upsert({
    where: key,
    create: {
      user_id: userId,
      product_id: data.product_id,
      mode: data.mode,
      rental_days: rentalDays,
      quantity,
      price_at_add: priceAtAdd,
    },
    update: { rental_days: rentalDays, quantity, price_at_add: priceAtAdd },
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
  if (mode !== "beli" && data.quantity !== undefined) {
    throw new BadRequestError("Only purchased items have a quantity");
  }

  const quantity = mode === "beli" ? data.quantity ?? item.quantity : 1;
  let priceAtAdd: Prisma.Decimal | null | undefined;
  if (mode !== item.mode || data.quantity !== undefined) {
    const product = await prisma.product.findUniqueOrThrow({
      where: { product_id: item.product_id },
    });
    if (mode !== item.mode) {
      assertModeAvailable(product, mode);
      priceAtAdd = modePrice(product, mode);
    }
    if (mode === "beli") assertQuantityInStock(quantity, product.stok_jual);
  }

  try {
    const updatedItem = await prisma.cartItem.update({
      where: { cart_item_id: id },
      data: {
        mode,
        rental_days: mode === "sewa" ? data.rental_days ?? item.rental_days ?? 1 : null,
        quantity,
        ...(priceAtAdd !== undefined && { price_at_add: priceAtAdd }),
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
      throw new AppError(`${name}: ${error.message}`, error.statusCode, error.details);
    }
    throw error;
  }
};

export const checkoutCart = async (data: CheckoutCartInput, userId: string) => {
  const cartItemIds = data.items.map((item) => item.cart_item_id);
  const startDates = new Map(
    data.items.map((item) => [item.cart_item_id, item.tanggal_mulai])
  );
  const expectedPrices = new Map(
    data.items.map((item) => [item.cart_item_id, item.expected_price])
  );

  const cartItems = await prisma.cartItem.findMany({
    where: { cart_item_id: { in: cartItemIds }, user_id: userId },
    include: {
      product: {
        include: {
          owner: {
            select: { store: { select: { ...storeLocationSelect, ...shippingStoreSelect } } },
          },
        },
      },
    },
  });

  if (cartItems.length !== cartItemIds.length) {
    throw new NotFoundError("Some cart items were not found. Please reload your cart");
  }

  for (const item of cartItems) {
    await withProductName(item.product.nama_kamera, () => {
      if (item.mode === "sewa") {
        assertRentable(item.product, userId);
        assertInRentalRange(item.product.owner.store, data.buyer_location);
        if (!startDates.get(item.cart_item_id)) {
          throw new BadRequestError("Start date is required for rental items");
        }
      } else {
        assertPurchasable(item.product, userId, item.quantity);
      }
    });
  }

  const priceChanges = cartItems.flatMap((item) => {
    const expected = expectedPrices.get(item.cart_item_id);
    const current = Number(
      (item.mode === "sewa" ? item.product.harga_sewa_per_hari : item.product.harga_jual) ?? 0
    );
    return expected === undefined || expected === current
      ? []
      : [
          {
            cart_item_id: item.cart_item_id,
            nama_kamera: item.product.nama_kamera,
            mode: item.mode,
            old_price: expected,
            new_price: current,
          },
        ];
  });
  if (priceChanges.length > 0) {
    throw new ConflictError("Some prices have changed. Please review your cart", {
      price_changes: priceChanges,
    });
  }

  const purchases = cartItems.filter((item) => item.mode === "beli");
  const hasRental = cartItems.length > purchases.length;
  const byCourier = purchases.length > 0 && (data.shipping_method ?? "PICKUP") === "COURIER";

  // Kombinasi pengiriman & pembayaran yang masuk akal
  if (isCodCourier(data.payment_method)) {
    if (!byCourier) {
      throw new BadRequestError("COD is only available for courier delivery");
    }
    if (hasRental) {
      throw new BadRequestError(
        "COD cannot be combined with rentals. Check out rentals separately"
      );
    }
  }
  if (byCourier && data.payment_method === PAY_AT_STORE_METHOD) {
    throw new BadRequestError(
      "Pay at the store is only available for store pickup. Choose online payment or COD"
    );
  }
  assertPaymentMethodAvailable(data.payment_method);

  // Ongkir dihitung ulang dari agregator sebelum transaksi database
  const packages = byCourier
    ? await planCourierPackages(purchases, {
        couriers: data.couriers,
        postalCode: data.shipping_postal_code!, // wajib untuk kurir (cart.model)
        location: data.buyer_location,
        paymentMethod: data.payment_method,
      })
    : [];

  const ordered = [...cartItems].sort((a, b) =>
    a.product_id < b.product_id ? -1 : a.product_id > b.product_id ? 1 : 0
  );

  const { rentals, sales, paymentId } = await prisma.$transaction(
    async (tx) => {
      const rentals: Awaited<ReturnType<typeof insertRental>>[] = [];
      const sales: Awaited<ReturnType<typeof insertSale>>[] = [];

      // Satu paket per toko; setiap item beli ditautkan ke paket tokonya
      const shipmentByItem = new Map<string, string>();
      for (const plan of packages) {
        const shipment = await insertShipment(tx, plan, {
          buyerId: userId,
          address: data.shipping_address!,
          postalCode: data.shipping_postal_code!,
          location: data.buyer_location,
          isCod: isCodCourier(data.payment_method),
        });
        for (const id of plan.cartItemIds) shipmentByItem.set(id, shipment.shipment_id);
      }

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
                quantity: item.quantity,
                paymentMethod: data.payment_method,
                // Ambil di toko tidak butuh alamat
                shippingAddress: byCourier ? data.shipping_address : null,
                shipmentId: shipmentByItem.get(item.cart_item_id) ?? null,
              })
            );
          }
        });
      }

      await tx.cartItem.deleteMany({
        where: { cart_item_id: { in: cartItemIds }, user_id: userId },
      });

      const payment = isOnlinePayment(data.payment_method)
        ? await createPaymentForOrders(tx, { userId, rentals, sales })
        : null;

      return { rentals, sales, paymentId: payment?.payment_id ?? null };
    },
    { timeout: 15_000 }
  );

  for (const rental of rentals) await afterRentalCreated(rental);
  for (const sale of sales) await afterSaleCreated(sale);
  await invalidateProductCache(); // stok jual & jadwal sewa berubah

  const shippingTotal = packages.reduce((sum, plan) => sum + plan.rate.price, 0);
  const totalDue =
    rentals.reduce((sum, rental) => sum + Number(rentalAmountDue(rental)), 0) +
    sales.reduce((sum, sale) => sum + Number(sale.total_harga), 0) +
    shippingTotal;

  const payment = paymentId
    ? { payment_id: paymentId, invoice_url: await startOnlinePayment(paymentId) }
    : null;

  return { rentals, sales, shipping_total: shippingTotal, total_due: totalDue, payment };
};
