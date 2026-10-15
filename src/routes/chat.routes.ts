import { Router } from "express";
import {
  getConversationsController,
  startConversationController,
  getMessagesController,
  sendMessageController,
  markConversationAsReadController,
} from "../controllers/chat.controller.js";
import { validate } from "../middlewares/validate.js";
import {
  startConversationSchema,
  sendMessageSchema,
  messageQuerySchema,
} from "../models/chat.model.js";
import { authenticateToken } from "../middlewares/jwtAuth.js";

const router = Router();

router.use(authenticateToken);

router.get("/", getConversationsController);
router.post("/", validate(startConversationSchema), startConversationController);
router.get("/:id/messages", validate(messageQuerySchema, "query"), getMessagesController);
router.post("/:id/messages", validate(sendMessageSchema), sendMessageController);
router.put("/:id/read", markConversationAsReadController);

export default router;
