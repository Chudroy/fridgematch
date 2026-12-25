import { NextResponse } from "next/server";
import { env } from "@/env";
import { getLatestMockMagicLink } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!env.MOCK_MODE) {
    return NextResponse.json(
      { error: "Not available in production" },
      { status: 404 }
    );
  }

  const email = new URL(request.url).searchParams.get("email")?.trim();
  if (!email) {
    return NextResponse.json({ url: null });
  }

  return NextResponse.json({ url: getLatestMockMagicLink(email) });
}
