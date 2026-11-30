import { Router } from "express";
import {
  getShipmentController,
  getShippingConfigController,
  getShippingRatesController,
  shippingWebhookController,
  simulateShipmentController,
} from "../controllers/shipping.controller.js";
import { authenticateToken } from "../middlewares/jwtAuth.js";
import { validate } from "../middlewares/validate.js";
import { shippingRatesSchema, simulateShipmentSchema } from "../models/shipping.model.js";

const router = Router();

router.post("/webhook", shippingWebhookController);

router.get("/config", getShippingConfigController);
router.post("/rates", authenticateToken, validate(shippingRatesSchema), getShippingRatesController);
router.get("/shipments/:id", authenticateToken, getShipmentController);
router.post(
  "/shipments/:id/simulate",
  authenticateToken,
  validate(simulateShipmentSchema),
  simulateShipmentController
);

export default router;
