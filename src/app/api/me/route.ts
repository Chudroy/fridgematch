import { NextResponse } from "next/server";
import { loadMePayload } from "@/lib/bootstrap";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const payload = await loadMePayload(request.headers);
    return NextResponse.json(payload);
  } catch (err) {
    return handleApiError(err, { route: "GET /api/me" });
  }
}
