import type { Request, Response } from "express";
import type { QueryParams } from "../types/express.js";
import {
  getWishlist,
  addToWishlist,
  removeFromWishlist,
  isInWishlist,
} from "../services/wishlist.service.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";
import { WISHLIST_ERROR_STATUS } from "../errors/wishlist.errors.js";

// GET: Get user's wishlist
export const getWishlistController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 20,
    };

    const result = await getWishlist(req.user!.userId, filters);

    return response.success(res, result, "Wishlist retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get wishlist", WISHLIST_ERROR_STATUS);
  }
};

// POST: Add product to wishlist
export const addToWishlistController = async (req: Request, res: Response) => {
  try {
    const item = await addToWishlist(req.body.product_id, req.user!.userId);

    return response.success(res, item, "Product added to wishlist successfully", 201);
  } catch (error) {
    return sendServiceError(res, error, "Failed to add product to wishlist", WISHLIST_ERROR_STATUS);
  }
};

// GET: Check whether a product is in the wishlist
export const checkWishlistController = async (req: Request<{ product_id: string }>, res: Response) => {
  try {
    const result = await isInWishlist(req.params.product_id, req.user!.userId);

    return response.success(res, result, "Wishlist status retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to check wishlist", WISHLIST_ERROR_STATUS);
  }
};

// DELETE: Remove product from wishlist
export const removeFromWishlistController = async (req: Request<{ product_id: string }>, res: Response) => {
  try {
    await removeFromWishlist(req.params.product_id, req.user!.userId);

    return response.success(res, null, "Product removed from wishlist successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to remove product from wishlist", WISHLIST_ERROR_STATUS);
  }
};
