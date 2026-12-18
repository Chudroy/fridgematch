import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db, ensureDbReady } from "@/db";
import { users } from "@/db/schema";
import type { SessionUser } from "@/lib/types";

export async function getSessionUser(
  requestHeaders?: Headers
): Promise<SessionUser | null> {
  await ensureDbReady();
  const hdrs = requestHeaders ?? (await headers());
  const session = await auth.api.getSession({ headers: hdrs });

  if (!session?.user?.id) {
    return null;
  }

  const [dbUser] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      image: users.image,
      credits: users.credits,
      isDemo: users.isDemo,
    })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!dbUser) {
    return null;
  }

  return dbUser;
}
