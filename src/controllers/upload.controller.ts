import type { Request, Response } from "express";
import { uploadProductImage } from "../services/upload.service.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";

// POST /uploads/product-image (multipart, field "image") -> { url, width, height }
export const uploadProductImageController = async (req: Request, res: Response) => {
  try {
    const image = await uploadProductImage(req.file, req.user!.userId);

    return response.success(res, image, "Image uploaded successfully", 201);
  } catch (error) {
    return sendServiceError(res, error, "Failed to upload image");
  }
};
