import { Router } from "express";
import {
  getCartController,
  addToCartController,
  updateCartItemController,
  removeCartItemController,
  clearCartController,
  checkoutCartController,
} from "../controllers/cart.controller.js";
import { validate } from "../middlewares/validate.js";
import {
  addToCartSchema,
  checkoutCartSchema,
  updateCartItemSchema,
} from "../models/cart.model.js";
import { authenticateToken } from "../middlewares/jwtAuth.js";

const router = Router();

router.use(authenticateToken);

router.get("/", getCartController);
router.post("/", validate(addToCartSchema), addToCartController);
router.post("/checkout", validate(checkoutCartSchema), checkoutCartController);
router.put("/:id", validate(updateCartItemSchema), updateCartItemController);
router.delete("/:id", removeCartItemController);
router.delete("/", clearCartController);

export default router;
