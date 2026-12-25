import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError, z } from "zod";
import {
  AppError,
  BadRequestError,
  ConflictError,
  NotFoundError,
  PaymentRequiredError,
  RateLimitError,
  UnauthorizedError,
  UpstreamServiceError,
  handleApiError,
} from "@/lib/errors";
import { saveRecipeSchema, searchRequestSchema } from "@/lib/types";

afterEach(() => {
  vi.restoreAllMocks();
});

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

  it("formats RateLimitError as 429 with exact Retry-After seconds and clamps past timestamps to 1", async () => {
    const frozenNow = Date.parse("2026-12-25T12:00:00.000Z");
    vi.spyOn(Date, "now").mockReturnValue(frozenNow);

    const future = new Date(frozenNow + 60_000);
    const res = handleApiError(new RateLimitError(future, 3));
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(res.headers.get("X-RateLimit-Reset")).toBe(future.toISOString());
    expect(res.headers.get("Retry-After")).toBe("60");
    expect(body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(body.error.resetAt).toBe(future.toISOString());

    const past = new Date(frozenNow - 10_000);
    const pastRes = handleApiError(new RateLimitError(past, 3));
    expect(pastRes.status).toBe(429);
    expect(pastRes.headers.get("Retry-After")).toBe("1");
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

  it("localizes API errors in Spanish including real schema Zod errors and unmapped messages while preserving error codes", async () => {
    const schemaCases: Array<{
      label: string;
      parse: () => { success: false; error: ZodError };
      expectedSubstring: string;
    }> = [
      {
        label: "empty ingredients list",
        parse: () => {
          const r = searchRequestSchema.safeParse({ ingredients: [] });
          expect(r.success).toBe(false);
          return r as { success: false; error: ZodError };
        },
        expectedSubstring: "nevera",
      },
      {
        label: "too many ingredients (>15)",
        parse: () => {
          const r = searchRequestSchema.safeParse({
            ingredients: Array.from({ length: 16 }, (_, i) => `item${i}`),
          });
          expect(r.success).toBe(false);
          return r as { success: false; error: ZodError };
        },
        expectedSubstring: "15 ingredientes",
      },
      {
        label: "empty ingredient string",
        parse: () => {
          const r = searchRequestSchema.safeParse({ ingredients: ["   "] });
          expect(r.success).toBe(false);
          return r as { success: false; error: ZodError };
        },
        expectedSubstring: "vacío",
      },
      {
        label: "ingredient longer than 40 chars",
        parse: () => {
          const r = searchRequestSchema.safeParse({
            ingredients: ["a".repeat(41)],
          });
          expect(r.success).toBe(false);
          return r as { success: false; error: ZodError };
        },
        expectedSubstring: "40 caracteres",
      },
      {
        label: "ingredient with invalid characters",
        parse: () => {
          const r = searchRequestSchema.safeParse({
            ingredients: ["pollo; drop"],
          });
          expect(r.success).toBe(false);
          return r as { success: false; error: ZodError };
        },
        expectedSubstring: "letras, números",
      },
      {
        label: "invalid recipe URL",
        parse: () => {
          const r = saveRecipeSchema.safeParse({
            recipeUrl: "not-a-url",
            title: "Soup",
            sourceDomain: "example.com",
          });
          expect(r.success).toBe(false);
          return r as { success: false; error: ZodError };
        },
        expectedSubstring: "URL de receta válida",
      },
      {
        label: "non-http(s) recipe URL",
        parse: () => {
          const r = saveRecipeSchema.safeParse({
            recipeUrl: "javascript:alert(1)",
            title: "Soup",
            sourceDomain: "example.com",
          });
          expect(r.success).toBe(false);
          return r as { success: false; error: ZodError };
        },
        expectedSubstring: "http o https",
      },
    ];

    for (const testCase of schemaCases) {
      const parsed = testCase.parse();
      const res = handleApiError(parsed.error, {}, "es");
      const body = await res.json();
      expect(res.status, testCase.label).toBe(400);
      expect(body.error.code, testCase.label).toBe("VALIDATION_ERROR");
      expect(body.error.message, testCase.label).toContain(
        testCase.expectedSubstring
      );
    }

    const unmappedZodErr = new ZodError([
      {
        code: "custom",
        path: ["foo"],
        message: "Some raw English Zod message",
      },
    ]);
    const unmappedRes = handleApiError(unmappedZodErr, {}, "es");
    const unmappedBody = await unmappedRes.json();
    expect(unmappedRes.status).toBe(400);
    expect(unmappedBody.error.message).not.toContain("raw English");

    const payRes = handleApiError(new PaymentRequiredError(), {}, "es");
    expect(payRes.status).toBe(402);
    expect((await payRes.json()).error.message).toContain("créditos");

    const upRes = handleApiError(new UpstreamServiceError("Tavily"), {}, "es");
    expect(upRes.status).toBe(502);
    expect((await upRes.json()).error.message).toContain("Tavily");

    const frozenNow = Date.parse("2026-12-25T12:00:00.000Z");
    vi.spyOn(Date, "now").mockReturnValue(frozenNow);
    const rateRes = handleApiError(
      new RateLimitError(new Date(frozenNow + 60_000), 3, "es"),
      {},
      "es"
    );
    expect(rateRes.status).toBe(429);
    expect(rateRes.headers.get("Retry-After")).toBe("60");
    expect((await rateRes.json()).error.message).toContain("búsquedas");

    const unknownRes = handleApiError(new Error("boom"), {}, "es");
    expect(unknownRes.status).toBe(500);
    expect((await unknownRes.json()).error.message).toContain("inesperado");
  });

  it("formats unknown Errors and non-Error throws as sanitized 500 INTERNAL_ERROR", async () => {
    const errRes = handleApiError(new Error("sensitive db stack"));
    const errBody = await errRes.json();
    expect(errRes.status).toBe(500);
    expect(errBody.error.code).toBe("INTERNAL_ERROR");
    expect(errBody.error.message).not.toContain("sensitive db stack");
    expect(errBody.error.requestId).toBeTruthy();

    const strRes = handleApiError("raw string throw");
    const strBody = await strRes.json();
    expect(strRes.status).toBe(500);
    expect(strBody.error.code).toBe("INTERNAL_ERROR");
    expect(strBody.error.message).not.toContain("raw string throw");
  });
});
