import type { Request, Response } from "express";
import type { QueryParams } from "../types/express.js";
import {
  getUserConversations,
  startConversation,
  getConversationMessages,
  sendMessage,
  markConversationAsRead,
} from "../services/chat.service.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";
import { CHAT_ERROR_STATUS } from "../errors/chat.errors.js";

// GET: Get user's conversations
export const getConversationsController = async (req: Request, res: Response) => {
  try {
    const result = await getUserConversations(req.user!.userId);

    return response.success(res, result, "Conversations retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get conversations", CHAT_ERROR_STATUS);
  }
};

// POST: Start a conversation (atau pakai percakapan yang sudah ada)
export const startConversationController = async (req: Request, res: Response) => {
  try {
    const { product_id, recipient_id, message } = req.body;

    const conversation = await startConversation(req.user!.userId, {
      product_id,
      recipient_id,
      message: message?.trim(),
    });

    return response.success(res, conversation, "Conversation started successfully", 201);
  } catch (error) {
    return sendServiceError(res, error, "Failed to start conversation", CHAT_ERROR_STATUS);
  }
};

// GET: Get messages in a conversation
export const getMessagesController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 30,
    };

    const result = await getConversationMessages(req.params.id, req.user!.userId, filters);

    return response.success(res, result, "Messages retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get messages", CHAT_ERROR_STATUS);
  }
};

// POST: Send a message
export const sendMessageController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const message = await sendMessage(req.params.id, req.user!.userId, req.body.content.trim());

    return response.success(res, message, "Message sent successfully", 201);
  } catch (error) {
    return sendServiceError(res, error, "Failed to send message", CHAT_ERROR_STATUS);
  }
};

// PUT: Mark conversation as read
export const markConversationAsReadController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const result = await markConversationAsRead(req.params.id, req.user!.userId);

    return response.success(res, result, "Conversation marked as read");
  } catch (error) {
    return sendServiceError(res, error, "Failed to mark conversation as read", CHAT_ERROR_STATUS);
  }
};
