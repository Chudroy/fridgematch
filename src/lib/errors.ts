import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { Locale } from "@/lib/i18n/locale";
import { getApiMessages } from "@/lib/i18n/api-messages";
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

  constructor(resetAt: Date, limit: number, locale: Locale = "en") {
    const iso = resetAt.toISOString();
    super(
      getApiMessages(locale).rateLimitExceeded(limit),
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

const ES_ZOD_TRANSLATIONS: Record<string, string> = {
  "Ingredient cannot be empty.": "El ingrediente no puede estar vacío.",
  "Each ingredient must be 40 characters or fewer.":
    "Cada ingrediente debe tener 40 caracteres o menos.",
  "Ingredients may only contain letters, numbers, spaces, commas, apostrophes, and hyphens.":
    "Los ingredientes solo pueden contener letras, números, espacios, comas, apóstrofos y guiones.",
  "Enter at least 1 ingredient from your fridge.":
    "Introduce al menos 1 ingrediente de tu nevera.",
  "You can search with up to 15 ingredients at a time.":
    "Puedes buscar con hasta 15 ingredientes a la vez.",
  "Valid recipe URL is required.": "Se requiere una URL de receta válida.",
  "Recipe URL must use http or https.":
    "La URL de la receta debe usar http o https.",
};

function localizeValidationMessage(
  rawMessage: string | undefined,
  locale: Locale
): string {
  const apiMsg = getApiMessages(locale);
  if (!rawMessage) {
    return apiMsg.invalidPayload;
  }
  if (locale === "es") {
    return ES_ZOD_TRANSLATIONS[rawMessage] ?? apiMsg.invalidPayload;
  }
  return rawMessage;
}

function localizeAppErrorMessage(err: AppError, locale: Locale): string {
  if (locale !== "es") {
    return err.message;
  }
  const apiMsg = getApiMessages(locale);
  if (err instanceof PaymentRequiredError) {
    return apiMsg.insufficientCredits;
  }
  if (err instanceof UpstreamServiceError) {
    const service =
      typeof err.details?.service === "string"
        ? err.details.service
        : "externo";
    return apiMsg.upstreamUnavailable(service);
  }
  return err.message;
}

export function handleApiError(
  err: unknown,
  context?: Record<string, unknown>,
  locale: Locale = "en"
) {
  const requestId = crypto.randomUUID();

  if (err instanceof ZodError) {
    const fieldErrors = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: localizeValidationMessage(issue.message, locale),
    }));

    logger.warn(
      { requestId, fieldErrors, ...context },
      "Request validation failed"
    );

    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message:
            fieldErrors[0]?.message ?? getApiMessages(locale).invalidPayload,
          details: { fields: fieldErrors },
          requestId,
        },
      },
      { status: 400 }
    );
  }

  if (err instanceof RateLimitError) {
    logger.warn(
      { requestId, resetAt: err.resetAt, ...context },
      "Rate limit exceeded"
    );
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
    const localizedMessage = localizeAppErrorMessage(err, locale);
    logger.warn(
      { requestId, code: err.code, statusCode: err.statusCode, ...context },
      err.message
    );

    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: localizedMessage,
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
        message: getApiMessages(locale).unexpectedError,
        requestId,
      },
    },
    { status: 500 }
  );
}
