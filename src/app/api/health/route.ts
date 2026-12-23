import { NextResponse } from "next/server";
import { checkDbHealth } from "@/db";
import { env, serviceModes } from "@/env";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  const checkedAt = new Date().toISOString();
  const isProd = env.NODE_ENV === "production";

  try {
    const dbHealth = await checkDbHealth();

    if (isProd) {
      return NextResponse.json(
        {
          status: dbHealth.ok ? "ok" : "degraded",
          checkedAt,
          database: { connected: dbHealth.ok },
        },
        { status: dbHealth.ok ? 200 : 503 }
      );
    }

    return NextResponse.json(
      {
        status: "ok",
        checkedAt,
        database: {
          connected: dbHealth.ok,
          driver: dbHealth.driver,
          latencyMs: dbHealth.latencyMs,
        },
        mockMode: env.MOCK_MODE,
        services: serviceModes,
      },
      { status: 200 }
    );
  } catch (err) {
    logger.error({ err }, "Health check failed");

    if (isProd) {
      return NextResponse.json(
        {
          status: "degraded",
          checkedAt,
          database: { connected: false },
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        status: "degraded",
        checkedAt,
        database: {
          connected: false,
          driver: serviceModes.database,
          latencyMs: null,
        },
        mockMode: env.MOCK_MODE,
        services: serviceModes,
      },
      { status: 503 }
    );
  }
}
