import prisma from "../config/prisma.js";
import { getUserNotifications } from "./notification.service.js";
import { getUserConversations } from "./chat.service.js";
import { getUserComplaints } from "./complaint.service.js";
import { getPendingReviews } from "./review.service.js";
import { getCart } from "./cart.service.js";
import { getWishlist, getWishlistProductIds } from "./wishlist.service.js";
import { getMyStore } from "./store.service.js";

// Jumlah item yang ditampilkan di dropdown navbar
const NAVBAR_LIMIT = 10;

const countActiveOrders = async (userId: string) => {
  const [rentals, sales] = await Promise.all([
    prisma.rentalTransaction.count({
      where: {
        user_id: userId,
        OR: [
          { status: { in: ["pending", "confirmed"] } },
          { status: "completed", deposit_status: "paid" },
        ],
      },
    }),
    prisma.saleTransaction.count({
      where: { user_id: userId, status: { in: ["pending", "confirmed"] } },
    }),
  ]);
  return { rentals, sales, total: rentals + sales };
};


const loadSection = async <T>(name: string, load: () => Promise<T>) => {
  try {
    return await load();
  } catch (error) {
    console.error(`[me/summary] Failed to load ${name}:`, error);
    return null;
  }
};


export const getMySummary = async (userId: string) => {
  const [
    notifications,
    conversations,
    complaints,
    pending_reviews,
    cart,
    wishlist,
    wishlist_ids,
    store,
    active_orders,
  ] = await Promise.all([
      loadSection("notifications", () =>
        getUserNotifications(userId, { limit: NAVBAR_LIMIT })
      ),
      loadSection("conversations", () => getUserConversations(userId)),
      loadSection("complaints", () =>
        getUserComplaints(userId, { limit: NAVBAR_LIMIT })
      ),
      loadSection("pending_reviews", () => getPendingReviews(userId)),
      loadSection("cart", () => getCart(userId)),
      loadSection("wishlist", () => getWishlist(userId, { limit: NAVBAR_LIMIT })),
      loadSection("wishlist_ids", () => getWishlistProductIds(userId)),
      loadSection("store", () => getMyStore(userId)),
      loadSection("active_orders", () => countActiveOrders(userId)),
    ]);

  return {
    notifications,
    conversations,
    complaints,
    pending_reviews,
    cart,
    wishlist,
    wishlist_ids,
    store,
    active_orders,
  };
};
