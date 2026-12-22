import { ensureDemoUser } from "@/lib/demo";
import { logger } from "@/lib/logger";

async function main() {
  const demo = await ensureDemoUser();
  logger.info(
    { id: demo.id, email: demo.email, credits: demo.credits },
    "Seeded FridgeMatch demo user successfully"
  );
  process.exit(0);
}

main().catch((err) => {
  logger.error({ err }, "Failed to seed database");
  process.exit(1);
});
