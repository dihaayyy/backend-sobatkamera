import { Router } from "express";
import {
  getPaymentController,
  payOrderController,
  xenditWebhookController,
} from "../controllers/payment.controller.js";
import { authenticateToken } from "../middlewares/jwtAuth.js";
import { validate } from "../middlewares/validate.js";
import { payOrderSchema } from "../models/payment.model.js";

const router = Router();

router.post("/xendit/webhook", xenditWebhookController);

router.post("/pay", authenticateToken, validate(payOrderSchema), payOrderController);
router.get("/:id", authenticateToken, getPaymentController);

export default router;
