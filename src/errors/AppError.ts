/* Error yang membawa status HTTP-nya sendiri.
Service melempar salah satu class di bawah, controller/errorHandler tinggal membaca statusCode.
details (opsional) dikirim ke klien di field `error`. */
export class AppError extends Error {
  constructor(
    message: string,
    public statusCode = 500,
    public details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Bad request") {
    super(message, 400);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized") {
    super(message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Forbidden", details?: unknown) {
    super(message, 403, details);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found") {
    super(message, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflict", details?: unknown) {
    super(message, 409, details);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = "Too many requests", public retryAfterSeconds?: number) {
    super(message, 429);
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = "Service temporarily unavailable") {
    super(message, 503);
  }
}
