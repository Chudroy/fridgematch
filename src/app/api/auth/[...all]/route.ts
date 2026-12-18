import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { ensureDbReady } from "@/db";

export const dynamic = "force-dynamic";

const handler = toNextJsHandler(auth);

export async function GET(request: Request) {
  await ensureDbReady();
  return handler.GET(request);
}

export async function POST(request: Request) {
  await ensureDbReady();
  return handler.POST(request);
}
