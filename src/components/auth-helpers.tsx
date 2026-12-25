"use client";

import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import type { Locale } from "@/lib/i18n/locale";
import type { AppMessages } from "@/lib/i18n/messages";
import { Alert } from "@/components/ui/alert";

export function resolveAuthErrorMessage(
  err: { code?: string; message?: string } | null | undefined,
  fallback: string,
  locale: Locale,
  errors: AppMessages["auth"]["errors"]
): string {
  if (!err) {
    return fallback;
  }
  if (locale === "es" && err.code) {
    const codeMap: Record<string, string> = {
      INVALID_EMAIL_OR_PASSWORD: errors.invalidCredentials,
      USER_ALREADY_EXISTS: errors.userAlreadyExists,
      USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: errors.userAlreadyExists,
      PASSWORD_TOO_SHORT: errors.passwordTooShort,
      PASSWORD_TOO_LONG: errors.passwordTooLong,
      INVALID_EMAIL: errors.invalidEmail,
      TOO_MANY_REQUESTS: errors.tooManyRequests,
    };
    const mapped = codeMap[err.code];
    if (mapped) {
      return mapped;
    }
    return fallback;
  }
  return err.message ?? fallback;
}

export async function fetchMockAuthPreview(
  email: string,
  mockMode: boolean
): Promise<string | null> {
  if (!mockMode) {
    return null;
  }
  const previewRes = await fetch(
    `/api/auth/mock-magic-link?email=${encodeURIComponent(email)}`
  );
  const previewData = (await previewRes.json()) as { url?: string };
  return previewData.url ?? null;
}

export function CheckInboxCard({
  title,
  description,
  error,
  previewUrl,
  previewLabel,
  footer,
}: {
  title: string;
  description: ReactNode;
  error?: string | null;
  previewUrl: string | null;
  previewLabel: string;
  footer: ReactNode;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-4 text-sm">
      <p className="font-medium text-foreground">{title}</p>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {description}
      </p>

      {error && <Alert>{error}</Alert>}

      {previewUrl && (
        <a
          href={previewUrl}
          className="inline-flex items-center gap-1 text-xs font-medium text-matcha underline underline-offset-4"
        >
          {previewLabel}
          <ExternalLink className="h-3 w-3" />
        </a>
      )}

      <div className="flex items-center justify-between pt-1 text-xs">
        {footer}
      </div>
    </div>
  );
}
