import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  DEMO_SAMPLE_FILTERS,
  DEMO_SAMPLE_INGREDIENTS,
  ensureDemoUser,
} from "@/lib/demo";
import { handleApiError } from "@/lib/errors";
import { logger } from "@/lib/logger";

const SET_COOKIE_HEADER = "set-cookie";

export const dynamic = "force-dynamic";

/**
 * 1-click "Try Sample Fridge" reviewer demo endpoint.
 * Seeds/refreshes the demo account in Postgres and signs the visitor in
 * using Better Auth's standard session cookie flow.
 */
export async function POST(request: Request) {
  try {
    const demoUser = await ensureDemoUser();

    const signInResponse = await auth.api.signInEmail({
      body: {
        email: demoUser.email,
        password: demoUser.password,
      },
      headers: request.headers,
      asResponse: true,
    });

    const response = NextResponse.json({
      user: {
        id: demoUser.id,
        name: demoUser.name,
        email: demoUser.email,
        image: null,
        credits: demoUser.credits,
        isDemo: true,
      },
      sampleIngredients: DEMO_SAMPLE_INGREDIENTS,
      sampleDietaryFilters: DEMO_SAMPLE_FILTERS,
    });

    // Forward Better Auth session Set-Cookie headers cleanly
    const setCookies =
      typeof signInResponse.headers.getSetCookie === "function"
        ? signInResponse.headers.getSetCookie()
        : [];

    if (setCookies.length > 0) {
      for (const cookie of setCookies) {
        response.headers.append(SET_COOKIE_HEADER, cookie);
      }
    } else {
      const singleCookie = signInResponse.headers.get(SET_COOKIE_HEADER);
      if (singleCookie) {
        response.headers.set(SET_COOKIE_HEADER, singleCookie);
      }
    }

    logger.info({ demoUserId: demoUser.id }, "Authenticated visitor into demo mode");
    return response;
  } catch (err) {
    return handleApiError(err, { route: "POST /api/demo" });
  }
}
