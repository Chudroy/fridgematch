import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { savedRecipes } from "@/db/schema";
import { getSessionUser } from "@/lib/session";
import {
  NotFoundError,
  UnauthorizedError,
  handleApiError,
} from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser(request.headers);
    if (!user) {
      throw new UnauthorizedError("Sign in to remove saved recipes.");
    }

    const { id } = await context.params;
    await ensureDbReady();

    const deleted = await db
      .delete(savedRecipes)
      .where(and(eq(savedRecipes.id, id), eq(savedRecipes.userId, user.id)))
      .returning({ id: savedRecipes.id });

    if (deleted.length === 0) {
      throw new NotFoundError("Saved recipe not found.");
    }

    return NextResponse.json({ deleted: true, id: deleted[0].id });
  } catch (err) {
    return handleApiError(err, { route: "DELETE /api/recipes/saved/[id]" });
  }
}
