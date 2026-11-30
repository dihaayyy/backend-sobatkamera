import type { Role } from "@prisma/client";

// Payload JWT yang dipasang ke req.user oleh middleware authenticateToken
export interface AuthUser {
  userId: string;
  email: string;
  role: Role;
}

// Query string yang dibaca controller (nilai tunggal, belum di-parse)
export type QueryParams = Record<string, string | undefined>;

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      rawBody?: Buffer;
    }
  }
}
