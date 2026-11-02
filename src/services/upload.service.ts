import type { UploadApiErrorResponse, UploadApiResponse } from "cloudinary";
import { getCloudinary } from "../config/cloudinary.js";
import { BadRequestError, ServiceUnavailableError } from "../errors/AppError.js";
import { assertActiveStore } from "./store.service.js";

const PRODUCT_FOLDER = "sobatkamera/products";

// Upload foto produk ke Cloudinary.
export const uploadProductImage = async (file: Express.Multer.File | undefined, userId: string) => {
  if (!file) {
    throw new BadRequestError("Choose a JPG, PNG, or WebP image");
  }

  const cloudinary = getCloudinary();
  if (!cloudinary) {
    throw new ServiceUnavailableError("Image upload is not configured on the server");
  }

  // Hanya penjual dengan toko aktif yang boleh memakai kuota upload
  await assertActiveStore(userId);

  try {
    const result = await new Promise<UploadApiResponse>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          {
            folder: PRODUCT_FOLDER,
            resource_type: "image",
            allowed_formats: ["jpg", "jpeg", "png", "webp"],
            transformation: [{ width: 1600, height: 1600, crop: "limit", quality: "auto" }],
          },
          (error, uploaded) => (error || !uploaded ? reject(error) : resolve(uploaded))
        )
        .end(file.buffer);
    });

    return { url: result.secure_url, width: result.width, height: result.height };
  } catch (error) {
    if ((error as UploadApiErrorResponse | undefined)?.http_code === 400) {
      throw new BadRequestError("The file is not a valid image");
    }
    console.error("Cloudinary upload failed:", error);
    throw new ServiceUnavailableError("Image upload failed, please try again");
  }
};
