import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, count, desc, eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { savedRecipes } from "@/db/schema";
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

export async function GET(request: Request) {
  const locale = getLocaleFromHeaders(request.headers);
  const apiMsg = getApiMessages(locale);

  try {
    const user = await getSessionUser(request.headers);
    if (!user) {
      throw new UnauthorizedError(apiMsg.signInToViewSaved);
    }

    await ensureDbReady();
    const rows = await db
      .select()
      .from(savedRecipes)
      .where(eq(savedRecipes.userId, user.id))
      .orderBy(desc(savedRecipes.createdAt));

    return NextResponse.json({
      recipes: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      })),
    });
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

    const [{ total }] = await db
      .select({ total: count() })
      .from(savedRecipes)
      .where(eq(savedRecipes.userId, user.id));

    if (total >= MAX_SAVED_RECIPES_PER_USER) {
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
    const pgCode =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === "23505") {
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

    if (!id && !recipeUrl) {
      throw new BadRequestError(apiMsg.missingDeleteParam);
    }

    await ensureDbReady();

    const deleted = await db
      .delete(savedRecipes)
      .where(
        id
          ? and(eq(savedRecipes.id, id), eq(savedRecipes.userId, user.id))
          : and(
              eq(savedRecipes.recipeUrl, recipeUrl!),
              eq(savedRecipes.userId, user.id)
            )
      )
      .returning({ id: savedRecipes.id });

    if (deleted.length === 0) {
      throw new NotFoundError(apiMsg.savedRecipeNotFound);
    }

    return NextResponse.json({ deleted: true, id: deleted[0].id });
  } catch (err) {
    return handleApiError(err, { route: "DELETE /api/recipes/saved" }, locale);
  }
}
