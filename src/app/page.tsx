import { headers } from "next/headers";
import { loadServerInitialData } from "@/lib/bootstrap";
import { FridgeMatchApp } from "@/components/fridgematch-app";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const reqHeaders = await headers();
  const initialData = await loadServerInitialData(reqHeaders);
  return <FridgeMatchApp initialData={initialData} />;
}
