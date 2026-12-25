import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { savedRecipes } from "@/db/schema";
import { listSavedRecipesForUser } from "@/lib/bootstrap";
import { getSessionUser } from "@/lib/session";
import { getApiMessages } from "@/lib/i18n/api-messages";
import { getLocaleFromHeaders } from "@/lib/i18n/locale";
import { saveRecipeSchema } from "@/lib/types";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  handleApiError,
} from "@/lib/errors";

export const dynamic = "force-dynamic";

const MAX_SAVED_RECIPES_PER_USER = 200;

function getPgErrorCode(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) {
    return undefined;
  }
  const record = err as { code?: unknown; cause?: unknown };
  if (typeof record.code === "string") {
    return record.code;
  }
  if (typeof record.cause === "object" && record.cause !== null) {
    const causeCode = (record.cause as { code?: unknown }).code;
    if (typeof causeCode === "string") {
      return causeCode;
    }
  }
  return undefined;
}

export async function GET(request: Request) {
  const locale = getLocaleFromHeaders(request.headers);
  const apiMsg = getApiMessages(locale);

  try {
    const user = await getSessionUser(request.headers);
    if (!user) {
      throw new UnauthorizedError(apiMsg.signInToViewSaved);
    }

    const recipes = await listSavedRecipesForUser(user.id);
    return NextResponse.json({ recipes });
  } catch (err) {
    return handleApiError(err, { route: "GET /api/recipes/saved" }, locale);
  }
}

export async function POST(request: Request) {
  const locale = getLocaleFromHeaders(request.headers);
  const apiMsg = getApiMessages(locale);

  try {
    const user = await getSessionUser(request.headers);
    if (!user) {
      throw new UnauthorizedError(apiMsg.signInToSave);
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new BadRequestError(apiMsg.invalidJson);
    }

    const input = saveRecipeSchema.parse(rawBody);
    await ensureDbReady();

    // Check unique (user_id, recipe_url)
    const [existing] = await db
      .select({ id: savedRecipes.id })
      .from(savedRecipes)
      .where(
        and(
          eq(savedRecipes.userId, user.id),
          eq(savedRecipes.recipeUrl, input.recipeUrl)
        )
      )
      .limit(1);

    if (existing) {
      throw new ConflictError(apiMsg.recipeAlreadySaved);
    }

    const [countRow] = await db
      .select({ total: count() })
      .from(savedRecipes)
      .where(eq(savedRecipes.userId, user.id));

    if ((countRow?.total ?? 0) >= MAX_SAVED_RECIPES_PER_USER) {
      throw new BadRequestError(
        apiMsg.savedRecipeCapReached(MAX_SAVED_RECIPES_PER_USER)
      );
    }

    const id = crypto.randomUUID();
    const [inserted] = await db
      .insert(savedRecipes)
      .values({
        id,
        userId: user.id,
        recipeUrl: input.recipeUrl,
        title: input.title,
        sourceDomain: input.sourceDomain,
        rating: input.rating ?? null,
        cookTime: input.cookTime ?? null,
        matchedIngredients: input.matchedIngredients,
        missingIngredients: input.missingIngredients,
      })
      .returning();

    if (!inserted) {
      throw new Error("Failed to insert saved recipe.");
    }

    return NextResponse.json(
      {
        recipe: {
          ...inserted,
          createdAt: inserted.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    // Handle Postgres unique constraint violation (23505) in race conditions
    if (getPgErrorCode(err) === "23505") {
      return handleApiError(
        new ConflictError(apiMsg.recipeAlreadySaved),
        { route: "POST /api/recipes/saved" },
        locale
      );
    }
    return handleApiError(err, { route: "POST /api/recipes/saved" }, locale);
  }
}

export async function DELETE(request: Request) {
  const locale = getLocaleFromHeaders(request.headers);
  const apiMsg = getApiMessages(locale);

  try {
    const user = await getSessionUser(request.headers);
    if (!user) {
      throw new UnauthorizedError(apiMsg.signInToManageSaved);
    }

    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    const recipeUrl = url.searchParams.get("recipeUrl");

    let condition;
    if (id) {
      condition = and(
        eq(savedRecipes.id, id),
        eq(savedRecipes.userId, user.id)
      );
    } else if (recipeUrl) {
      condition = and(
        eq(savedRecipes.recipeUrl, recipeUrl),
        eq(savedRecipes.userId, user.id)
      );
    } else {
      throw new BadRequestError(apiMsg.missingDeleteParam);
    }

    await ensureDbReady();

    const deleted = await db
      .delete(savedRecipes)
      .where(condition)
      .returning({ id: savedRecipes.id });

    const deletedRow = deleted[0];
    if (!deletedRow) {
      throw new NotFoundError(apiMsg.savedRecipeNotFound);
    }

    return NextResponse.json({ deleted: true, id: deletedRow.id });
  } catch (err) {
    return handleApiError(err, { route: "DELETE /api/recipes/saved" }, locale);
  }
}
