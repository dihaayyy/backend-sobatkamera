import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { response } from "../utils/response.js";

// Buat middleware validasi dari schema zod untuk body, query, atau params
export const validate =
  (schema: ZodType, source: "body" | "query" | "params" = "body") =>
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const validation = schema.safeParse(req[source]);
      if (!validation.success) {
        return response.validation(res, validation.error.format());
      }
      // req.query read-only di Express 5; controller sudah memberi default sendiri
      next();
    } catch (error) {
      return response.error(res, "Validation Error", 422, error.message);
    }
  };
