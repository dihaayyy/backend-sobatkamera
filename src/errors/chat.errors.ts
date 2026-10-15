// Pesan error dari chat.service beserta status HTTP-nya
export const CHAT_ERROR_STATUS: Record<string, number> = {
  "Conversation not found": 404,
  "Product not found": 404,
  "Recipient not found": 404,
  "Unauthorized to access this conversation": 403,
  "You cannot start a conversation with yourself": 400,
};
