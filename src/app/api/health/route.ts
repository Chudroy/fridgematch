import { NextResponse } from "next/server";
import { checkDbHealth } from "@/db";
import { env, serviceModes } from "@/env";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  const checkedAt = new Date().toISOString();

  try {
    const dbHealth = await checkDbHealth();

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
