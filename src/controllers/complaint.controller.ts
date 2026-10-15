import type { Request, Response } from "express";
import type { QueryParams } from "../types/express.js";
import {
  createComplaint,
  getUserComplaints,
  getOwnerComplaints,
  getAllComplaints,
  getComplaintById,
  updateComplaintStatus,
} from "../services/complaint.service.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";
import { COMPLAINT_ERROR_STATUS } from "../errors/complaint.errors.js";

const getFilters = (req: Request) => {
  const query = req.query as QueryParams;
  return {
    page: query.page || 1,
    limit: query.limit || 10,
    status: query.status,
  };
};

// POST: Create a complaint
export const createComplaintController = async (req: Request, res: Response) => {
  try {
    const { rental_transaction_id, sale_transaction_id, issue, description } = req.body;

    const complaint = await createComplaint(
      {
        rental_transaction_id,
        sale_transaction_id,
        issue: issue.trim(),
        description: description?.trim(),
      },
      req.user!.userId
    );

    return response.success(res, complaint, "Complaint created successfully", 201);
  } catch (error) {
    return sendServiceError(res, error, "Failed to create complaint", COMPLAINT_ERROR_STATUS);
  }
};

// GET: Get user's complaints
export const getUserComplaintsController = async (req: Request, res: Response) => {
  try {
    const result = await getUserComplaints(req.user!.userId, getFilters(req));

    return response.success(res, result, "User complaints retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get user complaints", COMPLAINT_ERROR_STATUS);
  }
};

// GET: Get complaints for user's products (as owner)
export const getOwnerComplaintsController = async (req: Request, res: Response) => {
  try {
    const result = await getOwnerComplaints(req.user!.userId, getFilters(req));

    return response.success(res, result, "Owner complaints retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get owner complaints", COMPLAINT_ERROR_STATUS);
  }
};

// GET: Get all complaints (Admin only)
export const getAllComplaintsController = async (req: Request, res: Response) => {
  try {
    const result = await getAllComplaints(getFilters(req));

    return response.success(res, result, "Complaints retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get complaints", COMPLAINT_ERROR_STATUS);
  }
};

// GET: Get complaint by ID
export const getComplaintByIdController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const complaint = await getComplaintById(req.params.id, req.user!.userId, req.user!.role);

    return response.success(res, complaint, "Complaint retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get complaint", COMPLAINT_ERROR_STATUS);
  }
};

// PUT: Update complaint status (Owner/Admin only)
export const updateComplaintStatusController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { status, response: complaintResponse } = req.body;

    const complaint = await updateComplaintStatus(
      req.params.id,
      { status, response: complaintResponse?.trim() },
      req.user!.userId,
      req.user!.role
    );

    return response.success(res, complaint, "Complaint status updated successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to update complaint status", COMPLAINT_ERROR_STATUS);
  }
};
