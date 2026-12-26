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

  it("formats RateLimitError as 429 with exact Retry-After seconds, reset metadata, and clamps past timestamps to 1", async () => {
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
    expect(body.error.details).toEqual({
      resetAt: future.toISOString(),
      limit: 3,
    });

    const past = new Date(frozenNow - 10_000);
    const pastRes = handleApiError(new RateLimitError(past, 3));
    expect(pastRes.status).toBe(429);
    expect(pastRes.headers.get("Retry-After")).toBe("1");
  });

  it.each([
    {
      label: "BadRequestError with details",
      err: new BadRequestError("bad", { field: "x" }),
      status: 400,
      code: "BAD_REQUEST",
      details: { field: "x" },
    },
    {
      label: "UnauthorizedError",
      err: new UnauthorizedError(),
      status: 401,
      code: "UNAUTHORIZED",
      details: undefined,
    },
    {
      label: "PaymentRequiredError",
      err: new PaymentRequiredError(),
      status: 402,
      code: "INSUFFICIENT_CREDITS",
      details: undefined,
    },
    {
      label: "NotFoundError",
      err: new NotFoundError("Missing recipe"),
      status: 404,
      code: "NOT_FOUND",
      details: undefined,
    },
    {
      label: "ConflictError",
      err: new ConflictError(),
      status: 409,
      code: "CONFLICT",
      details: undefined,
    },
    {
      label: "AppError default 500",
      err: new AppError("boom"),
      status: 500,
      code: "INTERNAL_ERROR",
      details: undefined,
    },
    {
      label: "UpstreamServiceError",
      err: new UpstreamServiceError("OpenAI", "Timeout"),
      status: 502,
      code: "UPSTREAM_ERROR",
      details: { service: "OpenAI" },
    },
  ])(
    "maps $label to its HTTP status, code, and optional details",
    async ({ err, status, code, details }) => {
      const res = handleApiError(err);
      const body = await res.json();
      expect(res.status).toBe(status);
      expect(body.error.code).toBe(code);
      expect(body.error.details).toEqual(details);
      expect(body.error.requestId).toBeTruthy();
    }
  );

  it.each([
    {
      label: "empty ingredients list",
      parse: () => searchRequestSchema.safeParse({ ingredients: [] }),
      expectedSubstring: "nevera",
    },
    {
      label: "too many ingredients (>15)",
      parse: () =>
        searchRequestSchema.safeParse({
          ingredients: Array.from({ length: 16 }, (_, i) => `item${i}`),
        }),
      expectedSubstring: "15 ingredientes",
    },
    {
      label: "empty ingredient string",
      parse: () => searchRequestSchema.safeParse({ ingredients: ["   "] }),
      expectedSubstring: "vacío",
    },
    {
      label: "ingredient longer than 40 chars",
      parse: () =>
        searchRequestSchema.safeParse({ ingredients: ["a".repeat(41)] }),
      expectedSubstring: "40 caracteres",
    },
    {
      label: "ingredient with invalid characters",
      parse: () =>
        searchRequestSchema.safeParse({ ingredients: ["pollo; drop"] }),
      expectedSubstring: "letras, números",
    },
    {
      label: "invalid recipe URL",
      parse: () =>
        saveRecipeSchema.safeParse({
          recipeUrl: "not-a-url",
          title: "Soup",
          sourceDomain: "example.com",
        }),
      expectedSubstring: "URL de receta válida",
    },
    {
      label: "non-http(s) recipe URL",
      parse: () =>
        saveRecipeSchema.safeParse({
          recipeUrl: "javascript:alert(1)",
          title: "Soup",
          sourceDomain: "example.com",
        }),
      expectedSubstring: "http o https",
    },
  ])(
    "localizes Spanish schema validation error for $label",
    async ({ parse, expectedSubstring }) => {
      const parsed = parse();
      expect(parsed.success).toBe(false);
      if (parsed.success) {
        return;
      }

      const res = handleApiError(parsed.error, {}, "es");
      const body = await res.json();
      expect(res.status).toBe(400);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.message).toContain(expectedSubstring);
    }
  );

  it("localizes unmapped ZodError, AppError subclasses, RateLimitError, and unknown errors in Spanish", async () => {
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
