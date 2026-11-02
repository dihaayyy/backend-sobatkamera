import { Router } from "express";
import {
  changeMyPasswordController,
  getMyOrderController,
  getMyProfileController,
  getMySummaryController,
  updateMyProfileController,
} from "../controllers/me.controller.js";
import { changePasswordSchema, updateProfileSchema } from "../models/user.model.js";
import { changePasswordLimiter } from "../middlewares/rateLimit.js";
import {
  activateStoreController,
  getMyStoreController,
  updateMyStoreController,
} from "../controllers/store.controller.js";
import { validate } from "../middlewares/validate.js";
import { createStoreSchema, updateStoreSchema } from "../models/store.model.js";
import { z } from "zod";

const myOrderParamsSchema = z.object({
  type: z.enum(["sewa", "beli"]),
  id: z.string().min(1),
});
import { authenticateToken } from "../middlewares/jwtAuth.js";

const router = Router();

router.use(authenticateToken);

router.get("/summary", getMySummaryController);

// Akun
router.get("/profile", getMyProfileController);
router.put("/profile", validate(updateProfileSchema), updateMyProfileController);
router.put("/password", changePasswordLimiter, validate(changePasswordSchema), changeMyPasswordController);

router.get("/orders/:type/:id", validate(myOrderParamsSchema, "params"), getMyOrderController);

// Toko penjual
router.get("/store", getMyStoreController);
router.post("/store", validate(createStoreSchema), activateStoreController);
router.put("/store", validate(updateStoreSchema), updateMyStoreController);

export default router;
