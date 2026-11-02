import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { response } from "../utils/response.js";

export const MAX_IMAGE_MB = 5;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => callback(null, IMAGE_TYPES.includes(file.mimetype)),
});

export const singleImage =
  (field: string) => (req: Request, res: Response, next: NextFunction) => {
    imageUpload.single(field)(req, res, (error: unknown) => {
      if (error instanceof multer.MulterError) {
        return error.code === "LIMIT_FILE_SIZE"
          ? response.error(res, `Image must be ${MAX_IMAGE_MB} MB or smaller`, 413)
          : response.error(res, error.message, 400);
      }
      if (error) return next(error);
      next();
    });
  };
