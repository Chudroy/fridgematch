import crypto from "crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { logger } from "@/lib/logger";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode = 500,
    code = "INTERNAL_ERROR",
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 400, "BAD_REQUEST", details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required.") {
    super(message, 401, "UNAUTHORIZED");
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action.") {
    super(message, 403, "FORBIDDEN");
  }
}

export class PaymentRequiredError extends AppError {
  constructor(
    message = "You are out of search credits. Top up with the Chef Pack to continue."
  ) {
    super(message, 402, "INSUFFICIENT_CREDITS");
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found.") {
    super(message, 404, "NOT_FOUND");
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource already exists.") {
    super(message, 409, "CONFLICT");
  }
}

export class RateLimitError extends AppError {
  public readonly resetAt: string;

  constructor(resetAt: Date, limit: number) {
    const iso = resetAt.toISOString();
    super(
      `Anonymous search limit reached (${limit} searches per 24 hours). Sign in for 5 free credits or try again later.`,
      429,
      "RATE_LIMIT_EXCEEDED",
      { resetAt: iso, limit }
    );
    this.resetAt = iso;
  }
}

export class UpstreamServiceError extends AppError {
  constructor(service: string, message?: string) {
    super(
      message ?? `Upstream ${service} service is temporarily unavailable.`,
      502,
      "UPSTREAM_ERROR",
      { service }
    );
  }
}

export function handleApiError(err: unknown, context?: Record<string, unknown>) {
  const requestId = crypto.randomUUID();

  if (err instanceof ZodError) {
    const fieldErrors = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));

    logger.warn({ requestId, fieldErrors, ...context }, "Request validation failed");

    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: fieldErrors[0]?.message ?? "Invalid request payload.",
          details: { fields: fieldErrors },
          requestId,
        },
      },
      { status: 400 }
    );
  }

  if (err instanceof RateLimitError) {
    logger.warn({ requestId, resetAt: err.resetAt, ...context }, "Rate limit exceeded");
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((new Date(err.resetAt).getTime() - Date.now()) / 1000)
    );

    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          resetAt: err.resetAt,
          details: err.details,
          requestId,
        },
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfterSeconds),
          "X-RateLimit-Reset": err.resetAt,
        },
      }
    );
  }

  if (err instanceof AppError) {
    logger.warn(
      { requestId, code: err.code, statusCode: err.statusCode, ...context },
      err.message
    );

    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
          requestId,
        },
      },
      { status: err.statusCode }
    );
  }

  logger.error({ requestId, err, ...context }, "Unhandled API error");

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred. Please try again.",
        requestId,
      },
    },
    { status: 500 }
  );
}
