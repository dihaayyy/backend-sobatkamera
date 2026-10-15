import type { Request, Response } from "express";
import {
  getCart,
  addToCart,
  updateCartItem,
  removeCartItem,
  clearCart,
} from "../services/cart.service.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";
import { CART_ERROR_STATUS } from "../errors/cart.errors.js";

// GET: Get user's cart
export const getCartController = async (req: Request, res: Response) => {
  try {
    const cart = await getCart(req.user!.userId);

    return response.success(res, cart, "Cart retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get cart", CART_ERROR_STATUS);
  }
};

// POST: Add product to cart
export const addToCartController = async (req: Request, res: Response) => {
  try {
    const { product_id, mode, rental_days } = req.body;

    const item = await addToCart({ product_id, mode, rental_days }, req.user!.userId);

    return response.success(res, item, "Product added to cart successfully", 201);
  } catch (error) {
    return sendServiceError(res, error, "Failed to add product to cart", CART_ERROR_STATUS);
  }
};

// PUT: Update cart item
export const updateCartItemController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const item = await updateCartItem(req.params.id, req.user!.userId, req.body.rental_days);

    return response.success(res, item, "Cart item updated successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to update cart item", CART_ERROR_STATUS);
  }
};

// DELETE: Remove item from cart
export const removeCartItemController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    await removeCartItem(req.params.id, req.user!.userId);

    return response.success(res, null, "Cart item removed successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to remove cart item", CART_ERROR_STATUS);
  }
};

// DELETE: Clear cart
export const clearCartController = async (req: Request, res: Response) => {
  try {
    const result = await clearCart(req.user!.userId);

    return response.success(res, result, "Cart cleared successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to clear cart", CART_ERROR_STATUS);
  }
};
