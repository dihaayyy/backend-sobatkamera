import { Router } from "express";
import authRoutes from "./auth.routes.js";
import productRoutes from "./product.routes.js";
import rentalRoutes from "./rental.routes.js";
import saleRoutes from "./sale.routes.js";
import reviewRoutes from "./review.routes.js";


const router = Router();

router.use("/auth", authRoutes);
router.use("/products", productRoutes);
router.use("/rentals", rentalRoutes);
router.use("/sales", saleRoutes);
router.use("/reviews", reviewRoutes);


export default router;
