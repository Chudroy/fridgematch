import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PaymentRequiredError,
  RateLimitError,
  UnauthorizedError,
  UpstreamServiceError,
  handleApiError,
} from "@/lib/errors";

describe("AppError hierarchy", () => {
  it("constructs default and custom error types with expected HTTP status codes", () => {
    expect(new AppError("boom")).toMatchObject({
      statusCode: 500,
      code: "INTERNAL_ERROR",
      message: "boom",
    });
    expect(new BadRequestError("bad", { field: "x" })).toMatchObject({
      statusCode: 400,
      code: "BAD_REQUEST",
      details: { field: "x" },
    });
    expect(new UnauthorizedError()).toMatchObject({
      statusCode: 401,
      code: "UNAUTHORIZED",
    });
    expect(new ForbiddenError()).toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
    expect(new PaymentRequiredError()).toMatchObject({
      statusCode: 402,
      code: "INSUFFICIENT_CREDITS",
    });
    expect(new NotFoundError()).toMatchObject({
      statusCode: 404,
      code: "NOT_FOUND",
    });
    expect(new ConflictError()).toMatchObject({
      statusCode: 409,
      code: "CONFLICT",
    });
    expect(new UpstreamServiceError("Tavily")).toMatchObject({
      statusCode: 502,
      code: "UPSTREAM_ERROR",
      details: { service: "Tavily" },
    });
  });

  it("captures resetAt ISO timestamp on RateLimitError", () => {
    const resetDate = new Date("2026-12-23T12:00:00.000Z");
    const err = new RateLimitError(resetDate, 3);

    expect(err.statusCode).toBe(429);
    expect(err.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(err.resetAt).toBe("2026-12-23T12:00:00.000Z");
    expect(err.details).toEqual({
      resetAt: "2026-12-23T12:00:00.000Z",
      limit: 3,
    });
  });
});

describe("handleApiError", () => {
  it("formats ZodError as 400 VALIDATION_ERROR with field list", async () => {
    const schema = z.object({ count: z.number().min(1) });
    const parsed = schema.safeParse({ count: 0 });
    expect(parsed.success).toBe(false);

    const res = handleApiError(parsed.error, { route: "POST /api/test" });
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details.fields).toHaveLength(1);
    expect(body.error.details.fields[0].path).toBe("count");
    expect(body.error.requestId).toBeTruthy();
  });

  it("formats RateLimitError as 429 with Retry-After and X-RateLimit-Reset headers", async () => {
    const future = new Date(Date.now() + 60_000);
    const res = handleApiError(new RateLimitError(future, 3));
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(res.headers.get("X-RateLimit-Reset")).toBe(future.toISOString());
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(body.error.resetAt).toBe(future.toISOString());
  });

  it("formats AppError subclasses with optional details", async () => {
    const withDetails = handleApiError(
      new UpstreamServiceError("OpenAI", "Timeout")
    );
    const bodyWithDetails = await withDetails.json();
    expect(withDetails.status).toBe(502);
    expect(bodyWithDetails.error.code).toBe("UPSTREAM_ERROR");
    expect(bodyWithDetails.error.details).toEqual({ service: "OpenAI" });

    const withoutDetails = handleApiError(new NotFoundError("Missing recipe"));
    const bodyWithoutDetails = await withoutDetails.json();
    expect(withoutDetails.status).toBe(404);
    expect(bodyWithoutDetails.error.details).toBeUndefined();
  });

  it("formats unknown errors as sanitized 500 INTERNAL_ERROR", async () => {
    const res = handleApiError(new Error("sensitive db stack"));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.message).not.toContain("sensitive db stack");
    expect(body.error.requestId).toBeTruthy();
  });
});
