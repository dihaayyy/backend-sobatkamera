import { Router } from "express";
import {
  getUserNotificationsController,
  getUnreadCountController,
  markAsReadController,
  markAllAsReadController,
  deleteNotificationController,
} from "../controllers/notification.controller.js";
import { validate } from "../middlewares/validate.js";
import { notificationQuerySchema } from "../models/notification.model.js";
import { authenticateToken } from "../middlewares/jwtAuth.js";

const router = Router();

router.use(authenticateToken);

router.get("/", validate(notificationQuerySchema, "query"), getUserNotificationsController);
router.get("/unread-count", getUnreadCountController);
router.put("/read-all", markAllAsReadController);
router.put("/:id/read", markAsReadController);
router.delete("/:id", deleteNotificationController);

export default router;
