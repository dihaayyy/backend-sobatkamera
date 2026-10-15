import type { Request, Response } from "express";
import type { QueryParams } from "../types/express.js";
import {
  getUserNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification,
} from "../services/notification.service.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";
import { NOTIFICATION_ERROR_STATUS } from "../errors/notification.errors.js";

// GET: Get user's notifications
export const getUserNotificationsController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 20,
      type: query.type,
      category: query.category,
      is_read: query.is_read,
    };

    const result = await getUserNotifications(req.user!.userId, filters);

    return response.success(res, result, "Notifications retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get notifications", NOTIFICATION_ERROR_STATUS);
  }
};

// GET: Get unread notification count
export const getUnreadCountController = async (req: Request, res: Response) => {
  try {
    const result = await getUnreadNotificationCount(req.user!.userId);

    return response.success(res, result, "Unread count retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get unread count", NOTIFICATION_ERROR_STATUS);
  }
};

// PUT: Mark a notification as read
export const markAsReadController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const notification = await markNotificationAsRead(req.params.id, req.user!.userId);

    return response.success(res, notification, "Notification marked as read");
  } catch (error) {
    return sendServiceError(res, error, "Failed to mark notification as read", NOTIFICATION_ERROR_STATUS);
  }
};

// PUT: Mark all notifications as read
export const markAllAsReadController = async (req: Request, res: Response) => {
  try {
    const result = await markAllNotificationsAsRead(req.user!.userId);

    return response.success(res, result, "All notifications marked as read");
  } catch (error) {
    return sendServiceError(res, error, "Failed to mark notifications as read", NOTIFICATION_ERROR_STATUS);
  }
};

// DELETE: Delete a notification
export const deleteNotificationController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    await deleteNotification(req.params.id, req.user!.userId);

    return response.success(res, null, "Notification deleted successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to delete notification", NOTIFICATION_ERROR_STATUS);
  }
};
