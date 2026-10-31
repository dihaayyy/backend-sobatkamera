import { getUserNotifications } from "./notification.service.js";
import { getUserConversations } from "./chat.service.js";
import { getUserComplaints } from "./complaint.service.js";
import { getPendingReviews } from "./review.service.js";
import { getCart } from "./cart.service.js";
import { getWishlist, getWishlistProductIds } from "./wishlist.service.js";
import { getMyStore } from "./store.service.js";

// Jumlah item yang ditampilkan di dropdown navbar
const NAVBAR_LIMIT = 10;

// Satu bagian gagal tidak menggagalkan seluruh ringkasan: bagian itu bernilai null
// dan frontend tetap memakai data sebelumnya.
const loadSection = async <T>(name: string, load: () => Promise<T>) => {
  try {
    return await load();
  } catch (error) {
    console.error(`[me/summary] Failed to load ${name}:`, error);
    return null;
  }
};

// Semua data navbar dalam satu request (menggantikan 6 request terpisah).
// Isi tiap bagian sama dengan respons endpoint aslinya.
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
      // Menentukan menu "Buka Toko" / "Toko Saya" di navbar
      loadSection("store", () => getMyStore(userId)),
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
  };
};
