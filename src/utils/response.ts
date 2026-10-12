import type { Response } from "express";

export const response = {
  // Success response
  success: (
    res: Response,
    data: unknown,
    message = "Success",
    statusCode = 200
  ): void => {
    res.status(statusCode).json({
      status: true,
      message,
      data,
    });
  },

  // Error response - selalu tampilkan error untuk debugging
  error: (
    res: Response,
    message = "Error",
    statusCode = 500,
    error: unknown = null
  ): void => {
    const responseObj: { status: boolean; message: string; error?: unknown } = {
      status: false,
      message,
    };
    if (error) {
      responseObj.error = error; // Selalu tampilkan error untuk debugging
    }
    res.status(statusCode).json(responseObj);
  },

  // Validation error
  validation: (
    res: Response,
    errors: unknown,
    message = "Validation error",
    statusCode = 422
  ): void => {
    res.status(statusCode).json({
      status: false,
      message,
      errors,
    });
  },
};
