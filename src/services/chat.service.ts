import prisma from "../config/prisma.js";
import { getPagination } from "../utils/pagination.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../errors/AppError.js";
import type { StartConversationInput } from "../models/chat.model.js";

const userSelect = {
  user_id: true,
  name: true,
  fullname: true,
};

const participantSelect = {
  ...userSelect,
  store: { select: { nama_toko: true, slug: true } },
};

const productSelect = {
  product_id: true,
  nama_kamera: true,
  gambar: true,
};

// Pastikan user adalah salah satu peserta percakapan
const getConversationForUser = async (conversationId: string, userId: string) => {
  const conversation = await prisma.conversation.findUnique({
    where: { conversation_id: conversationId },
  });

  if (!conversation) {
    throw new NotFoundError("Conversation not found");
  }

  if (conversation.buyer_id !== userId && conversation.seller_id !== userId) {
    throw new ForbiddenError("Unauthorized to access this conversation");
  }

  return conversation;
};

// Get all conversations of the logged in user (sebagai pembeli maupun penjual).
export const getUserConversations = async (userId: string) => {
  const conversations = await prisma.conversation.findMany({
    where: {
      OR: [{ buyer_id: userId }, { seller_id: userId, messages: { some: {} } }],
    },
    include: {
      buyer: { select: participantSelect },
      seller: { select: participantSelect },
      product: { select: productSelect },
      messages: {
        orderBy: { created_at: "desc" },
        take: 1,
      },
      _count: {
        select: {
          messages: { where: { is_read: false, sender_id: { not: userId } } },
        },
      },
    },
    orderBy: { last_message_at: "desc" },
  });

  const result = conversations.map(
    ({ buyer, seller, messages, _count, ...conversation }) => ({
      ...conversation,
      buyer,
      seller,
      // Lawan bicara dari sudut pandang user yang login
      other_user: conversation.buyer_id === userId ? seller : buyer,
      last_message: messages[0] ?? null,
      unread_count: _count.messages,
    })
  );

  return {
    conversations: result,
    total_unread: result.reduce((sum, item) => sum + item.unread_count, 0),
  };
};

// Start (or reuse) a conversation with a product owner or another user
export const startConversation = async (
  userId: string,
  data: StartConversationInput
) => {
  let recipientId = data.recipient_id;

  if (data.product_id) {
    const product = await prisma.product.findUnique({
      where: { product_id: data.product_id },
    });

    if (!product) {
      throw new NotFoundError("Product not found");
    }

    recipientId = product.owner_id;
  }

  if (!recipientId) {
    throw new NotFoundError("Recipient not found");
  }

  if (recipientId === userId) {
    throw new BadRequestError("You cannot start a conversation with yourself");
  }

  const recipient = await prisma.user.findUnique({
    where: { user_id: recipientId },
  });

  if (!recipient) {
    throw new NotFoundError("Recipient not found");
  }

  return prisma.$transaction(async (tx) => {
    // Satu percakapan per pasangan user, siapa pun yang memulai
    let conversation = await tx.conversation.findFirst({
      where: {
        OR: [
          { buyer_id: userId, seller_id: recipientId },
          { buyer_id: recipientId, seller_id: userId },
        ],
      },
    });

    if (!conversation) {
      conversation = await tx.conversation.create({
        data: {
          buyer_id: userId,
          seller_id: recipientId,
          product_id: data.product_id ?? null,
        },
      });
    } else if (data.product_id) {
      conversation = await tx.conversation.update({
        where: { conversation_id: conversation.conversation_id },
        data: { product_id: data.product_id },
      });
    }

    if (data.message) {
      const message = await tx.message.create({
        data: {
          conversation_id: conversation.conversation_id,
          sender_id: userId,
          content: data.message,
        },
      });

      conversation = await tx.conversation.update({
        where: { conversation_id: conversation.conversation_id },
        data: { last_message_at: message.created_at },
      });
    }

    return tx.conversation.findUnique({
      where: { conversation_id: conversation.conversation_id },
      include: {
        buyer: { select: participantSelect },
        seller: { select: participantSelect },
        product: { select: productSelect },
      },
    });
  });
};

// Get messages in a conversation; pesan dari lawan bicara otomatis ditandai terbaca.
export const getConversationMessages = async (
  conversationId: string,
  userId: string,
  filters: { before?: string; limit?: number | string } = {}
) => {
  const { before, limit = 30 } = filters;
  await getConversationForUser(conversationId, userId);

  const { take } = getPagination(1, limit, 30);
  const where = { conversation_id: conversationId };

  let cursorFilter = {};
  if (before) {
    const cursor = await prisma.message.findFirst({
      where: { ...where, message_id: before },
      select: { created_at: true, message_id: true },
    });
    if (!cursor) {
      throw new NotFoundError("Message not found");
    }
    cursorFilter = {
      OR: [
        { created_at: { lt: cursor.created_at } },
        { created_at: cursor.created_at, message_id: { lt: cursor.message_id } },
      ],
    };
  }

  const [messages] = await Promise.all([
    prisma.message.findMany({
      where: { ...where, ...cursorFilter },
      include: { sender: { select: userSelect } },
      orderBy: [{ created_at: "desc" }, { message_id: "desc" }],
      take: take + 1,
    }),
    prisma.message.updateMany({
      where: { ...where, sender_id: { not: userId }, is_read: false },
      data: { is_read: true },
    }),
  ]);

  const hasMore = messages.length > take;

  return {
    messages: messages.slice(0, take).reverse(),
    has_more: hasMore,
  };
};

// Send a message in a conversation
export const sendMessage = async (
  conversationId: string,
  userId: string,
  content: string
) => {
  await getConversationForUser(conversationId, userId);

  return prisma.$transaction(async (tx) => {
    const message = await tx.message.create({
      data: {
        conversation_id: conversationId,
        sender_id: userId,
        content,
      },
      include: { sender: { select: userSelect } },
    });

    await tx.conversation.update({
      where: { conversation_id: conversationId },
      data: { last_message_at: message.created_at },
    });

    return message;
  });
};

// Mark all messages from the other user as read
export const markConversationAsRead = async (
  conversationId: string,
  userId: string
) => {
  await getConversationForUser(conversationId, userId);

  const result = await prisma.message.updateMany({
    where: {
      conversation_id: conversationId,
      sender_id: { not: userId },
      is_read: false,
    },
    data: { is_read: true },
  });

  return { updated: result.count };
};
