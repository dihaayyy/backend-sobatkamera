import { Router } from "express";
import {
  getWishlistController,
  addToWishlistController,
  checkWishlistController,
  removeFromWishlistController,
} from "../controllers/wishlist.controller.js";
import { validate } from "../middlewares/validate.js";
import { addToWishlistSchema, wishlistQuerySchema } from "../models/cart.model.js";
import { authenticateToken } from "../middlewares/jwtAuth.js";

const router = Router();

router.use(authenticateToken);

router.get("/", validate(wishlistQuerySchema, "query"), getWishlistController);
router.post("/", validate(addToWishlistSchema), addToWishlistController);
router.get("/:product_id", checkWishlistController);
router.delete("/:product_id", removeFromWishlistController);

export default router;
