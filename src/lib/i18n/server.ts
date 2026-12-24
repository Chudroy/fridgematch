import { cookies, headers } from "next/headers";
import {
  LOCALE_COOKIE_NAME,
  resolveRequestLocale,
  type Locale,
} from "@/lib/i18n/locale";

export async function getServerLocale(): Promise<Locale> {
  const [cookieStore, reqHeaders] = await Promise.all([cookies(), headers()]);
  return resolveRequestLocale(
    cookieStore.get(LOCALE_COOKIE_NAME)?.value,
    reqHeaders.get("accept-language")
  );
}
