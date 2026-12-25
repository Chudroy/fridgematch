import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { savedRecipes } from "@/db/schema";
import { getApiMessages } from "@/lib/i18n/api-messages";
import { getLocaleFromHeaders } from "@/lib/i18n/locale";
import { getSessionUser } from "@/lib/session";
import { NotFoundError, UnauthorizedError, handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const locale = getLocaleFromHeaders(request.headers);
  const apiMsg = getApiMessages(locale);

  try {
    const user = await getSessionUser(request.headers);
    if (!user) {
      throw new UnauthorizedError(apiMsg.signInToRemoveSaved);
    }

    const { id } = await context.params;
    await ensureDbReady();

    const deleted = await db
      .delete(savedRecipes)
      .where(and(eq(savedRecipes.id, id), eq(savedRecipes.userId, user.id)))
      .returning({ id: savedRecipes.id });

    const deletedRow = deleted[0];
    if (!deletedRow) {
      throw new NotFoundError(apiMsg.savedRecipeNotFound);
    }

    return NextResponse.json({ deleted: true, id: deletedRow.id });
  } catch (err) {
    return handleApiError(
      err,
      { route: "DELETE /api/recipes/saved/[id]" },
      locale
    );
  }
}
