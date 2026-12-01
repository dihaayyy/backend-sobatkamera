import type { Request, Response } from "express";
import {
  getCart,
  addToCart,
  updateCartItem,
  removeCartItem,
  clearCart,
  checkoutCart,
} from "../services/cart.service.js";
import { checkoutCartSchema } from "../models/cart.model.js";
import { parseBuyerLocation } from "../utils/geo.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";

// GET: Get user's cart
export const getCartController = async (req: Request, res: Response) => {
  try {
    const cart = await getCart(req.user!.userId, parseBuyerLocation(req.query));

    return response.success(res, cart, "Cart retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get cart");
  }
};

// POST: Add product to cart
export const addToCartController = async (req: Request, res: Response) => {
  try {
    const { product_id, mode, rental_days, quantity, replace_quantity } = req.body;

    const item = await addToCart(
      { product_id, mode, rental_days, quantity, replace_quantity },
      req.user!.userId
    );

    return response.success(res, item, "Product added to cart successfully", 201);
  } catch (error) {
    return sendServiceError(res, error, "Failed to add product to cart");
  }
};

// PUT: Update cart item
export const updateCartItemController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { mode, rental_days, quantity } = req.body;

    const item = await updateCartItem(req.params.id, req.user!.userId, {
      mode,
      rental_days,
      quantity,
    });

    return response.success(res, item, "Cart item updated successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to update cart item");
  }
};

// DELETE: Remove item from cart
export const removeCartItemController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    await removeCartItem(req.params.id, req.user!.userId);

    return response.success(res, null, "Cart item removed successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to remove cart item");
  }
};

// DELETE: Clear cart
export const clearCartController = async (req: Request, res: Response) => {
  try {
    const result = await clearCart(req.user!.userId);

    return response.success(res, result, "Cart cleared successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to clear cart");
  }
};

// POST: Checkout selected cart items
export const checkoutCartController = async (req: Request, res: Response) => {
  try {
    const result = await checkoutCart(checkoutCartSchema.parse(req.body), req.user!.userId);

    return response.success(res, result, "Checkout successful", 201);
  } catch (error) {
    return sendServiceError(res, error, "Failed to checkout cart");
  }
};
