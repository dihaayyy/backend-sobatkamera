import { Router } from "express";
import { updateUserRoleController } from "../controllers/user.controller.js";
import { validate } from "../middlewares/validate.js";
import { updateUserRoleSchema } from "../models/user.model.js";
import { authenticateToken, requireRole } from "../middlewares/jwtAuth.js";

const router = Router();

// Admin only routes
router.use(authenticateToken, requireRole("ADMIN"));

router.put("/:id/role", validate(updateUserRoleSchema), updateUserRoleController);

export default router;
