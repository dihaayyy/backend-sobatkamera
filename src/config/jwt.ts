import jwt, { type JwtPayload } from "jsonwebtoken";
import type { AuthUser } from "../types/express.js";

const secret = () => process.env.JWT_SECRET as string;

const JWT_EXPIRES_IN = (process.env.JWT_EXPIRATION ||
  "1d") as jwt.SignOptions["expiresIn"];

// Isi token: data user + iat/exp (detik) yang ditambahkan jsonwebtoken
export type AccessTokenPayload = AuthUser & { iat: number; exp: number };

export const signAccessToken = (user: AuthUser) =>
  jwt.sign(
    { userId: user.userId, email: user.email, role: user.role },
    secret(),
    { expiresIn: JWT_EXPIRES_IN }
  );

// Melempar error kalau tanda tangan salah atau token kedaluwarsa
export const verifyAccessToken = (token: string) =>
  jwt.verify(token, secret()) as AccessTokenPayload;

// Masa berlaku token dalam detik. JWT_EXPIRATION bisa "1d", "12h", 3600, dst.,
// jadi dihitung dengan membuat token contoh lalu membaca selisih exp - iat.
export const TOKEN_LIFETIME_SECONDS = (() => {
  const probe = jwt.sign({}, "lifetime-probe", { expiresIn: JWT_EXPIRES_IN });
  const { iat, exp } = jwt.decode(probe) as JwtPayload;
  return exp! - iat!;
})();
