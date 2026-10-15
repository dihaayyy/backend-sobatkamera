import type { Request, Response } from "express";
import type { QueryParams } from "../types/express.js";
import {
  getAllRentals,
  getRentalById,
  createRental,
  updateRental,
  cancelRental,
  getUserRentals,
  getOwnerRentals,
  updateRentalStatus,
  updateDepositStatus,
  updateRentalFulfillmentStatus,
  markRentalAsPaid,
} from "../services/rental.service.js";
import { response } from "../utils/response.js";
import type { UpdateRentalInput } from "../models/rental.model.js";

// GET: Get all rental transactions with filtering and pagination (Admin only)
export const getAllRentalsController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      status: query.status,
      deposit_status: query.deposit_status,
      user_id: query.user_id,
      product_id: query.product_id,
      start_date: query.start_date,
      end_date: query.end_date,
      payment_method: query.payment_method,
      fulfillment_status: query.fulfillment_status,
    };

    const result = await getAllRentals(filters);

    return response.success(
      res,
      result,
      "Rental transactions retrieved successfully"
    );
  } catch (error) {
    console.error("Error getting rental transactions:", error);
    return response.error(
      res,
      "Failed to get rental transactions",
      500,
      error.message
    );
  }
};

// GET: Get rental transaction by ID
export const getRentalByIdController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    const rental = await getRentalById(id);

    // Check authorization (renter, product owner, or admin can view)
    const isRenter = rental.user_id === userId;
    const isProductOwner = rental.product.owner_id === userId;
    const isAdmin = userRole === "ADMIN";

    if (!isRenter && !isProductOwner && !isAdmin) {
      return response.error(res, "Unauthorized to view this rental", 403);
    }

    return response.success(
      res,
      rental,
      "Rental transaction retrieved successfully"
    );
  } catch (error) {
    if (error.message === "Rental transaction not found") {
      return response.error(res, error.message, 404);
    }
    console.error("Error getting rental transaction:", error);
    return response.error(
      res,
      "Failed to get rental transaction",
      500,
      error.message
    );
  }
};

// POST: Create new rental transaction
export const createRentalController = async (req: Request, res: Response) => {
  try {
    const {
      product_id,
      tanggal_mulai,
      tanggal_selesai,
      deposit_amount,
      payment_method,
    } = req.body;

    const userId = req.user!.userId;

    const rentalData = {
      product_id,
      tanggal_mulai,
      tanggal_selesai,
      deposit_amount: deposit_amount ? parseFloat(deposit_amount) : undefined,
      payment_method,
    };

    const rental = await createRental(rentalData, userId);

    return response.success(
      res,
      rental,
      "Rental transaction created successfully",
      201
    );
  } catch (error) {
    if (error.message === "Product not found") {
      return response.error(res, error.message, 404);
    }
    if (
      error.message === "Product is not available for rental" ||
      error.message === "Product is out of stock for rental" ||
      error.message === "You cannot rent your own product" ||
      error.message === "Product is already booked for the selected dates"
    ) {
      return response.error(res, error.message, 400);
    }
    console.error("Error creating rental transaction:", error);
    return response.error(
      res,
      "Failed to create rental transaction",
      500,
      error.message
    );
  }
};

// PUT: Update rental transaction
export const updateRentalController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Filter out undefined values
    const updateData: UpdateRentalInput = {};
    const allowedFields = [
      "tanggal_mulai",
      "tanggal_selesai",
      "deposit_amount",
      "status",
      "deposit_status",
      "payment_method",
    ] as const;

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        if (field === "deposit_amount") {
          updateData[field] = parseFloat(req.body[field]);
        } else {
          updateData[field] = req.body[field];
        }
      }
    });

    const rental = await updateRental(id, updateData, userId, userRole);

    return response.success(
      res,
      rental,
      "Rental transaction updated successfully"
    );
  } catch (error) {
    if (error.message === "Rental transaction not found") {
      return response.error(res, error.message, 404);
    }
    if (
      error.message === "Unauthorized to update this rental" ||
      error.message === "Cannot update completed or cancelled rental"
    ) {
      return response.error(res, error.message, 403);
    }
    console.error("Error updating rental transaction:", error);
    return response.error(
      res,
      "Failed to update rental transaction",
      500,
      error.message
    );
  }
};

// DELETE: Cancel rental transaction
export const cancelRentalController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    const rental = await cancelRental(id, userId, userRole);

    return response.success(
      res,
      rental,
      "Rental transaction cancelled successfully"
    );
  } catch (error) {
    if (error.message === "Rental transaction not found") {
      return response.error(res, error.message, 404);
    }
    if (
      error.message === "Unauthorized to cancel this rental" ||
      error.message === "Rental is already completed or cancelled"
    ) {
      return response.error(res, error.message, 403);
    }
    console.error("Error cancelling rental transaction:", error);
    return response.error(
      res,
      "Failed to cancel rental transaction",
      500,
      error.message
    );
  }
};

// GET: Get user's rental history
export const getUserRentalsController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const userId = req.user!.userId;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      status: query.status,
      deposit_status: query.deposit_status,
      fulfillment_status: query.fulfillment_status,
    };

    const result = await getUserRentals(userId, filters);

    return response.success(
      res,
      result,
      "User rental history retrieved successfully"
    );
  } catch (error) {
    console.error("Error getting user rental history:", error);
    return response.error(
      res,
      "Failed to get user rental history",
      500,
      error.message
    );
  }
};

// GET: Get rentals for user's products (as owner)
export const getOwnerRentalsController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const ownerId = req.user!.userId;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      status: query.status,
      deposit_status: query.deposit_status,
      fulfillment_status: query.fulfillment_status,
    };

    const result = await getOwnerRentals(ownerId, filters);

    return response.success(
      res,
      result,
      "Owner rental transactions retrieved successfully"
    );
  } catch (error) {
    console.error("Error getting owner rental transactions:", error);
    return response.error(
      res,
      "Failed to get owner rental transactions",
      500,
      error.message
    );
  }
};

// PUT: Update rental status (Admin/Owner only)
export const updateRentalStatusController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Check if user is admin or product owner
    const rental = await getRentalById(id);
    const isProductOwner = rental.product.owner_id === userId;
    const isAdmin = userRole === "ADMIN";

    if (!isProductOwner && !isAdmin) {
      return response.error(res, "Unauthorized to update rental status", 403);
    }

    const updatedRental = await updateRentalStatus(id, status);

    return response.success(
      res,
      updatedRental,
      "Rental status updated successfully"
    );
  } catch (error) {
    if (error.message === "Rental transaction not found") {
      return response.error(res, error.message, 404);
    }
    console.error("Error updating rental status:", error);
    return response.error(
      res,
      "Failed to update rental status",
      500,
      error.message
    );
  }
};

// PUT: Update fulfillment status (Admin/Owner only)
export const updateRentalFulfillmentStatusController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const { fulfillment_status } = req.body;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Check if user is admin or product owner
    const rental = await getRentalById(id);
    const isProductOwner = rental.product.owner_id === userId;
    const isAdmin = userRole === "ADMIN";

    if (!isProductOwner && !isAdmin) {
      return response.error(res, "Unauthorized to update fulfillment status", 403);
    }

    const updatedRental = await updateRentalFulfillmentStatus(id, fulfillment_status);

    return response.success(
      res,
      updatedRental,
      "Fulfillment status updated successfully"
    );
  } catch (error) {
    if (error.message === "Rental transaction not found") {
      return response.error(res, error.message, 404);
    }
    if (error.message === "Rental must be confirmed before updating fulfillment status") {
      return response.error(res, error.message, 400);
    }
    console.error("Error updating fulfillment status:", error);
    return response.error(
      res,
      "Failed to update fulfillment status",
      500,
      error.message
    );
  }
};

// PUT: Mark rental as paid (Admin/Owner only)
export const markRentalAsPaidController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Check if user is admin or product owner
    const rental = await getRentalById(id);
    const isProductOwner = rental.product.owner_id === userId;
    const isAdmin = userRole === "ADMIN";

    if (!isProductOwner && !isAdmin) {
      return response.error(res, "Unauthorized to confirm payment", 403);
    }

    const updatedRental = await markRentalAsPaid(id);

    return response.success(res, updatedRental, "Payment confirmed successfully");
  } catch (error) {
    if (error.message === "Rental transaction not found") {
      return response.error(res, error.message, 404);
    }
    if (
      error.message === "Cannot pay a cancelled rental" ||
      error.message === "Rental is already paid"
    ) {
      return response.error(res, error.message, 400);
    }
    console.error("Error confirming rental payment:", error);
    return response.error(
      res,
      "Failed to confirm payment",
      500,
      error.message
    );
  }
};

// PUT: Update deposit status (Admin/Owner only)
export const updateDepositStatusController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const { deposit_status } = req.body;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Check if user is admin or product owner
    const rental = await getRentalById(id);
    const isProductOwner = rental.product.owner_id === userId;
    const isAdmin = userRole === "ADMIN";

    if (!isProductOwner && !isAdmin) {
      return response.error(res, "Unauthorized to update deposit status", 403);
    }

    const updatedRental = await updateDepositStatus(id, deposit_status);

    return response.success(
      res,
      updatedRental,
      "Deposit status updated successfully"
    );
  } catch (error) {
    if (error.message === "Rental transaction not found") {
      return response.error(res, error.message, 404);
    }
    console.error("Error updating deposit status:", error);
    return response.error(
      res,
      "Failed to update deposit status",
      500,
      error.message
    );
  }
};
