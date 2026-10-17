import { Router } from "express";
import {
  createComplaintController,
  getUserComplaintsController,
  getOwnerComplaintsController,
  getAllComplaintsController,
  getComplaintByIdController,
  updateComplaintStatusController,
} from "../controllers/complaint.controller.js";
import { validate } from "../middlewares/validate.js";
import {
  createComplaintSchema,
  updateComplaintStatusSchema,
  complaintQuerySchema,
} from "../models/complaint.model.js";
import { authenticateToken, isAdmin } from "../middlewares/jwtAuth.js";
import { complaintLimiter } from "../middlewares/rateLimit.js";

const router = Router();

router.use(authenticateToken);

router.post("/", complaintLimiter, validate(createComplaintSchema), createComplaintController);
router.get("/my-complaints", validate(complaintQuerySchema, "query"), getUserComplaintsController);
router.get("/my-products-complaints", validate(complaintQuerySchema, "query"), getOwnerComplaintsController);
router.get("/:id", getComplaintByIdController);

// Owner/Admin routes
router.put("/:id/status", validate(updateComplaintStatusSchema), updateComplaintStatusController);

// Admin only routes
router.get("/", isAdmin, validate(complaintQuerySchema, "query"), getAllComplaintsController);

export default router;
