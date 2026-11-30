import { Router } from "express";
import authRoutes from "./auth.routes.js";
import productRoutes from "./product.routes.js";
import rentalRoutes from "./rental.routes.js";
import saleRoutes from "./sale.routes.js";
import reviewRoutes from "./review.routes.js";
import notificationRoutes from "./notification.routes.js";
import chatRoutes from "./chat.routes.js";
import complaintRoutes from "./complaint.routes.js";
import cartRoutes from "./cart.routes.js";
import wishlistRoutes from "./wishlist.routes.js";
import meRoutes from "./me.routes.js";
import userRoutes from "./user.routes.js";
import geoRoutes from "./geo.routes.js";
import storeRoutes from "./store.routes.js";
import uploadRoutes from "./upload.routes.js";
import paymentRoutes from "./payment.routes.js";
import internalRoutes from "./internal.routes.js";
import shippingRoutes from "./shipping.routes.js";


const router = Router();

router.use("/auth", authRoutes);
router.use("/products", productRoutes);
router.use("/rentals", rentalRoutes);
router.use("/sales", saleRoutes);
router.use("/reviews", reviewRoutes);
router.use("/notifications", notificationRoutes);
router.use("/chats", chatRoutes);
router.use("/complaints", complaintRoutes);
router.use("/cart", cartRoutes);
router.use("/wishlist", wishlistRoutes);
router.use("/me", meRoutes);
router.use("/users", userRoutes);
router.use("/geo", geoRoutes);
router.use("/stores", storeRoutes);
router.use("/uploads", uploadRoutes);
router.use("/payments", paymentRoutes);
router.use("/internal", internalRoutes);
router.use("/shipping", shippingRoutes);


export default router;
