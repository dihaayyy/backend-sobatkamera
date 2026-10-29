import { Router } from "express";
import { getMySummaryController } from "../controllers/me.controller.js";
import {
  activateStoreController,
  getMyStoreController,
  updateMyStoreController,
} from "../controllers/store.controller.js";
import { validate } from "../middlewares/validate.js";
import { createStoreSchema, updateStoreSchema } from "../models/store.model.js";
import { authenticateToken } from "../middlewares/jwtAuth.js";

const router = Router();

router.use(authenticateToken);

router.get("/summary", getMySummaryController);

// Toko penjual
router.get("/store", getMyStoreController);
router.post("/store", validate(createStoreSchema), activateStoreController);
router.put("/store", validate(updateStoreSchema), updateMyStoreController);

export default router;
