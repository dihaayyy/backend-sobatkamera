import type { Request, Response } from "express";
import type { QueryParams } from "../types/express.js";
import {
  getAllSales,
  getSaleById,
  createSale,
  updateSale,
  cancelSale,
  getUserSales,
  getOwnerSales,
  updateSaleStatus,
  updateSaleFulfillmentStatus,
  markSaleAsPaid
} from "../services/sale.service.js";
import { response } from "../utils/response.js";
import type { UpdateSaleInput } from "../models/sale.model.js";

// GET: Get all sale transactions with filtering and pagination (Admin only)
export const getAllSalesController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      status: query.status,
      user_id: query.user_id,
      product_id: query.product_id,
      payment_method: query.payment_method,
      fulfillment_status: query.fulfillment_status
    };

    const result = await getAllSales(filters);
    
    return response.success(res, result, "Sale transactions retrieved successfully");
  } catch (error) {
    console.error("Error getting sale transactions:", error);
    return response.error(res, "Failed to get sale transactions", 500, error.message);
  }
};

// GET: Get sale transaction by ID
export const getSaleByIdController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;
    
    const sale = await getSaleById(id);
    
    // Check authorization (buyer, product owner, or admin can view)
    const isBuyer = sale.user_id === userId;
    const isProductOwner = sale.product.owner_id === userId;
    const isAdmin = userRole === "ADMIN";

    if (!isBuyer && !isProductOwner && !isAdmin) {
      return response.error(res, "Unauthorized to view this sale", 403);
    }
    
    return response.success(res, sale, "Sale transaction retrieved successfully");
  } catch (error) {
    if (error.message === "Sale transaction not found") {
      return response.error(res, error.message, 404);
    }
    console.error("Error getting sale transaction:", error);
    return response.error(res, "Failed to get sale transaction", 500, error.message);
  }
};

// POST: Create new sale transaction
export const createSaleController = async (req: Request, res: Response) => {
  try {
    const {
      product_id,
      payment_method,
      shipping_address
    } = req.body;

    const userId = req.user!.userId;

    const saleData = {
      product_id,
      payment_method,
      shipping_address
    };

    const sale = await createSale(saleData, userId);
    
    return response.success(res, sale, "Purchase order created successfully", 201);
  } catch (error) {
    if (error.message === "Product not found") {
      return response.error(res, error.message, 404);
    }
    if (error.message === "Product is not available for sale" ||
        error.message === "Product is out of stock for sale" ||
        error.message === "You cannot buy your own product") {
      return response.error(res, error.message, 400);
    }
    console.error("Error creating sale transaction:", error);
    return response.error(res, "Failed to create purchase order", 500, error.message);
  }
};

// PUT: Update sale transaction
export const updateSaleController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;
    
    // Filter out undefined values
    const updateData: UpdateSaleInput = {};
    const allowedFields = ['payment_method', 'shipping_address', 'status'] as const;

    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        updateData[field] = req.body[field];
      }
    });

    const sale = await updateSale(id, updateData, userId, userRole);
    
    return response.success(res, sale, "Sale transaction updated successfully");
  } catch (error) {
    if (error.message === "Sale transaction not found") {
      return response.error(res, error.message, 404);
    }
    if (error.message === "Unauthorized to update this sale" ||
        error.message === "Cannot update completed or cancelled sale") {
      return response.error(res, error.message, 403);
    }
    console.error("Error updating sale transaction:", error);
    return response.error(res, "Failed to update sale transaction", 500, error.message);
  }
};

// DELETE: Cancel sale transaction
export const cancelSaleController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;
    
    const sale = await cancelSale(id, userId, userRole);
    
    return response.success(res, sale, "Purchase order cancelled successfully");
  } catch (error) {
    if (error.message === "Sale transaction not found") {
      return response.error(res, error.message, 404);
    }
    if (error.message === "Unauthorized to cancel this sale" ||
        error.message === "Sale is already completed or cancelled") {
      return response.error(res, error.message, 403);
    }
    console.error("Error cancelling sale transaction:", error);
    return response.error(res, "Failed to cancel purchase order", 500, error.message);
  }
};

// GET: Get user's purchase history
export const getUserSalesController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const userId = req.user!.userId;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      status: query.status,
      fulfillment_status: query.fulfillment_status
    };

    const result = await getUserSales(userId, filters);
    
    return response.success(res, result, "User purchase history retrieved successfully");
  } catch (error) {
    console.error("Error getting user purchase history:", error);
    return response.error(res, "Failed to get user purchase history", 500, error.message);
  }
};

// GET: Get sales for user's products (as owner)
export const getOwnerSalesController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const ownerId = req.user!.userId;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      status: query.status,
      fulfillment_status: query.fulfillment_status
    };

    const result = await getOwnerSales(ownerId, filters);
    
    return response.success(res, result, "Owner sale transactions retrieved successfully");
  } catch (error) {
    console.error("Error getting owner sale transactions:", error);
    return response.error(res, "Failed to get owner sale transactions", 500, error.message);
  }
};

// PUT: Update sale status (Admin/Owner only)
export const updateSaleStatusController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Check if user is admin or product owner
    const sale = await getSaleById(id);
    const isProductOwner = sale.product.owner_id === userId;
    const isAdmin = userRole === "ADMIN";

    if (!isProductOwner && !isAdmin) {
      return response.error(res, "Unauthorized to update sale status", 403);
    }

    const updatedSale = await updateSaleStatus(id, status);
    
    return response.success(res, updatedSale, "Sale status updated successfully");
  } catch (error) {
    if (error.message === "Sale transaction not found") {
      return response.error(res, error.message, 404);
    }
    console.error("Error updating sale status:", error);
    return response.error(res, "Failed to update sale status", 500, error.message);
  }
};

// PUT: Update fulfillment status (Admin/Owner only)
export const updateSaleFulfillmentStatusController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const { fulfillment_status } = req.body;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Check if user is admin or product owner
    const sale = await getSaleById(id);
    const isProductOwner = sale.product.owner_id === userId;
    const isAdmin = userRole === "ADMIN";

    if (!isProductOwner && !isAdmin) {
      return response.error(res, "Unauthorized to update fulfillment status", 403);
    }

    const updatedSale = await updateSaleFulfillmentStatus(id, fulfillment_status);

    return response.success(res, updatedSale, "Fulfillment status updated successfully");
  } catch (error) {
    if (error.message === "Sale transaction not found") {
      return response.error(res, error.message, 404);
    }
    if (error.message === "Sale must be confirmed before updating fulfillment status") {
      return response.error(res, error.message, 400);
    }
    console.error("Error updating fulfillment status:", error);
    return response.error(res, "Failed to update fulfillment status", 500, error.message);
  }
};

// PUT: Mark sale as paid (Admin/Owner only)
export const markSaleAsPaidController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Check if user is admin or product owner
    const sale = await getSaleById(id);
    const isProductOwner = sale.product.owner_id === userId;
    const isAdmin = userRole === "ADMIN";

    if (!isProductOwner && !isAdmin) {
      return response.error(res, "Unauthorized to confirm payment", 403);
    }

    const updatedSale = await markSaleAsPaid(id);

    return response.success(res, updatedSale, "Payment confirmed successfully");
  } catch (error) {
    if (error.message === "Sale transaction not found") {
      return response.error(res, error.message, 404);
    }
    if (
      error.message === "Cannot pay a cancelled sale" ||
      error.message === "Sale is already paid"
    ) {
      return response.error(res, error.message, 400);
    }
    console.error("Error confirming sale payment:", error);
    return response.error(res, "Failed to confirm payment", 500, error.message);
  }
};