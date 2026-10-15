import type { Response } from "express";
import { response } from "./response.js";

// Kirim error dari service: pesan yang dikenal dipetakan ke status HTTP-nya,
// selebihnya dianggap 500 dengan pesan fallback
export const sendServiceError = (
  res: Response,
  error: any,
  fallbackMessage: string,
  statusByMessage: Record<string, number>
) => {
  const statusCode = statusByMessage[error.message];
  if (statusCode) {
    return response.error(res, error.message, statusCode);
  }
  console.error(`${fallbackMessage}:`, error);
  return response.error(res, fallbackMessage, 500, error.message);
};
