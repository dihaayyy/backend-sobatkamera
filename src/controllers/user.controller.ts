import type { Request, Response } from "express";
import { updateUserRole } from "../services/user.service.js";
import { response } from "../utils/response.js";
import { sendServiceError } from "../utils/serviceError.js";

// PUT: Change user role (Admin only)
export const updateUserRoleController = async (
  req: Request<{ id: string }>,
  res: Response
) => {
  try {
    const user = await updateUserRole(req.params.id, req.body.role, req.user!.userId);

    return response.success(
      res,
      user,
      "User role updated successfully. The user must log in again."
    );
  } catch (error) {
    return sendServiceError(res, error, "Failed to update user role");
  }
};
