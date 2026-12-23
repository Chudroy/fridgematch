import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, count, desc, eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { savedRecipes } from "@/db/schema";
import { getSessionUser } from "@/lib/session";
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
  try {
    const user = await getSessionUser(request.headers);
    if (!user) {
      throw new UnauthorizedError("Sign in to view your saved recipes.");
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
    return handleApiError(err, { route: "GET /api/recipes/saved" });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser(request.headers);
    if (!user) {
      throw new UnauthorizedError("Sign in to save recipes.");
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new BadRequestError("Request body must be valid JSON.");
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
      throw new ConflictError("This recipe is already in your saved list.");
    }

    const [{ total }] = await db
      .select({ total: count() })
      .from(savedRecipes)
      .where(eq(savedRecipes.userId, user.id));

    if (total >= MAX_SAVED_RECIPES_PER_USER) {
      throw new BadRequestError(
        `You can save up to ${MAX_SAVED_RECIPES_PER_USER} recipes. Remove an older one to save more.`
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
        new ConflictError("This recipe is already in your saved list."),
        { route: "POST /api/recipes/saved" }
      );
    }
    return handleApiError(err, { route: "POST /api/recipes/saved" });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getSessionUser(request.headers);
    if (!user) {
      throw new UnauthorizedError("Sign in to manage saved recipes.");
    }

    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    const recipeUrl = url.searchParams.get("recipeUrl");

    if (!id && !recipeUrl) {
      throw new BadRequestError("Provide either 'id' or 'recipeUrl' query parameter.");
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
      throw new NotFoundError("Saved recipe not found.");
    }

    return NextResponse.json({ deleted: true, id: deleted[0].id });
  } catch (err) {
    return handleApiError(err, { route: "DELETE /api/recipes/saved" });
  }
}
