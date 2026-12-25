"use client";

import { useState, type SubmitEvent } from "react";
import { Mail } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import type { Locale } from "@/lib/i18n/locale";
import type { AppMessages } from "@/lib/i18n/messages";
import {
  CheckInboxCard,
  fetchMockAuthPreview,
  resolveAuthErrorMessage,
} from "@/components/auth-helpers";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function MagicLinkTab({
  mockMode,
  loading,
  locale,
  authMsg,
  setLoading,
}: {
  mockMode: boolean;
  loading: boolean;
  locale: Locale;
  authMsg: AppMessages["auth"];
  setLoading: (value: boolean) => void;
}) {
  const [magicEmail, setMagicEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [magicLinkPreview, setMagicLinkPreview] = useState<string | null>(null);

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedEmail = magicEmail.trim();
    if (!trimmedEmail) {
      return;
    }

    setLoading(true);
    setFormError(null);
    setMagicLinkPreview(null);
    try {
      const result = await authClient.signIn.magicLink({
        email: trimmedEmail,
        callbackURL: "/",
      });
      if (result.error) {
        setFormError(
          resolveAuthErrorMessage(
            result.error,
            authMsg.errors.magicLinkFailed,
            locale,
            authMsg.errors
          )
        );
        return;
      }

      setSentTo(trimmedEmail);
      setMagicLinkPreview(await fetchMockAuthPreview(trimmedEmail, mockMode));
    } catch {
      setFormError(authMsg.errors.magicLinkFailed);
    } finally {
      setLoading(false);
    }
  };

  if (sentTo) {
    return (
      <CheckInboxCard
        title={authMsg.checkInboxTitle}
        description={
          <>
            {authMsg.magicSentPrefix}{" "}
            <strong className="font-medium text-foreground">{sentTo}</strong>.
          </>
        }
        previewUrl={magicLinkPreview}
        previewLabel={authMsg.openLocalMagicLink}
        footer={
          <Button
            type="button"
            variant="text"
            size="inline"
            onClick={() => {
              setSentTo(null);
              setMagicLinkPreview(null);
              setFormError(null);
            }}
            className="py-2 no-underline"
          >
            {authMsg.useDifferentEmail}
          </Button>
        }
      />
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
      <Input
        type="email"
        required
        placeholder={authMsg.emailPlaceholder}
        value={magicEmail}
        onChange={(e) => setMagicEmail(e.target.value)}
      />

      {formError && <Alert>{formError}</Alert>}

      <Button type="submit" size="lg" disabled={loading} className="w-full">
        <Mail className="h-4 w-4" />
        {loading ? authMsg.sending : authMsg.sendMagicLinkCta}
      </Button>
    </form>
  );
}
