"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { ExternalLink, Mail } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import type { Locale } from "@/lib/i18n/locale";
import type { AppMessages } from "@/lib/i18n/messages";
import { SocialAuthButtons } from "@/components/auth-social-buttons";
import { useLocale } from "@/components/locale-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface AuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mockMode: boolean;
  oauthGithub: boolean;
  oauthGoogle: boolean;
  onAuthSuccess: () => Promise<void>;
}

function getEmailSubmitLabel(
  loading: boolean,
  mode: "signin" | "signup",
  authMsg: AppMessages["auth"]
): string {
  if (loading) {
    return authMsg.pleaseWait;
  }
  return mode === "signup" ? authMsg.createAccountCta : authMsg.signInCta;
}

function resolveAuthErrorMessage(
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

async function fetchMockAuthPreview(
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

function CheckInboxCard({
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

async function runEmailAuthRequest(
  mode: "signin" | "signup",
  email: string,
  password: string,
  name: string
) {
  if (mode === "signup") {
    return authClient.signUp.email({
      email,
      password,
      name: name.trim() || (email.split("@")[0] ?? email),
      callbackURL: "/",
    });
  }
  return authClient.signIn.email({ email, password });
}

function EmailPasswordTab({
  mockMode,
  loading,
  locale,
  authMsg,
  setLoading,
  onAuthSuccess,
  onClose,
}: {
  mockMode: boolean;
  loading: boolean;
  locale: Locale;
  authMsg: AppMessages["auth"];
  setLoading: (value: boolean) => void;
  onAuthSuccess: () => Promise<void>;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"signin" | "signup">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [verificationSentTo, setVerificationSentTo] = useState<string | null>(
    null
  );
  const [verificationPreview, setVerificationPreview] = useState<string | null>(
    null
  );
  const [resent, setResent] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      return;
    }

    setLoading(true);
    setFormError(null);
    setVerificationPreview(null);
    setResent(false);
    try {
      const res = await runEmailAuthRequest(mode, trimmedEmail, password, name);

      if (res.error) {
        if (res.error.code === "EMAIL_NOT_VERIFIED") {
          setVerificationSentTo(trimmedEmail);
          setVerificationPreview(
            await fetchMockAuthPreview(trimmedEmail, mockMode)
          );
          return;
        }
        const fallback =
          mode === "signup"
            ? authMsg.errors.createAccountFailed
            : authMsg.errors.invalidCredentials;
        setFormError(
          resolveAuthErrorMessage(res.error, fallback, locale, authMsg.errors)
        );
        return;
      }

      if (mode === "signup" && !res.data?.token) {
        setVerificationSentTo(trimmedEmail);
        setVerificationPreview(
          await fetchMockAuthPreview(trimmedEmail, mockMode)
        );
        return;
      }

      await onAuthSuccess();
      onClose();
    } catch {
      setFormError(authMsg.errors.authRequestFailed);
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!verificationSentTo) {
      return;
    }
    setLoading(true);
    setFormError(null);
    try {
      const res = await authClient.sendVerificationEmail({
        email: verificationSentTo,
        callbackURL: "/",
      });
      if (res.error) {
        setFormError(
          resolveAuthErrorMessage(
            res.error,
            authMsg.errors.resendFailed,
            locale,
            authMsg.errors
          )
        );
        return;
      }
      setVerificationPreview(
        await fetchMockAuthPreview(verificationSentTo, mockMode)
      );
      setResent(true);
    } catch {
      setFormError(authMsg.errors.resendFailed);
    } finally {
      setLoading(false);
    }
  };

  if (verificationSentTo) {
    return (
      <CheckInboxCard
        title={authMsg.checkInboxTitle}
        description={
          <>
            {authMsg.verificationSentPrefix}{" "}
            <strong className="font-medium text-foreground">
              {verificationSentTo}
            </strong>
            . {authMsg.verificationSentSuffix}
          </>
        }
        error={formError}
        previewUrl={verificationPreview}
        previewLabel={authMsg.openLocalVerification}
        footer={
          <>
            <Button
              type="button"
              variant="link"
              size="inline"
              disabled={loading}
              onClick={() => void handleResendVerification()}
              className="py-2 font-medium text-foreground"
            >
              {resent ? authMsg.resent : authMsg.resendEmail}
            </Button>
            <Button
              type="button"
              variant="text"
              size="inline"
              onClick={() => {
                setVerificationSentTo(null);
                setVerificationPreview(null);
                setFormError(null);
                setMode("signin");
              }}
              className="py-2 no-underline"
            >
              {authMsg.backToSignIn}
            </Button>
          </>
        }
      />
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
      {mode === "signup" && (
        <Input
          type="text"
          placeholder={authMsg.namePlaceholder}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
        />
      )}
      <Input
        type="email"
        required
        placeholder={authMsg.emailPlaceholder}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="email"
      />
      <Input
        type="password"
        required
        minLength={8}
        placeholder={authMsg.passwordPlaceholder}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete={mode === "signup" ? "new-password" : "current-password"}
      />

      {formError && <Alert>{formError}</Alert>}

      <Button type="submit" size="lg" disabled={loading} className="w-full">
        {getEmailSubmitLabel(loading, mode, authMsg)}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        {mode === "signup" ? (
          <>
            {authMsg.alreadyHaveAccount}{" "}
            <Button
              type="button"
              variant="link"
              size="inline"
              className="py-2 font-medium text-foreground"
              onClick={() => {
                setFormError(null);
                setMode("signin");
              }}
            >
              {authMsg.signInCta}
            </Button>
          </>
        ) : (
          <>
            {authMsg.newToFridgeMatch}{" "}
            <Button
              type="button"
              variant="link"
              size="inline"
              className="py-2 font-medium text-foreground"
              onClick={() => {
                setFormError(null);
                setMode("signup");
              }}
            >
              {authMsg.createFreeAccount}
            </Button>
          </>
        )}
      </p>
    </form>
  );
}

function MagicLinkTab({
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

  const handleSubmit = async (e: FormEvent) => {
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

export function AuthModal({
  open,
  onOpenChange,
  mockMode,
  oauthGithub,
  oauthGoogle,
  onAuthSuccess,
}: AuthModalProps) {
  const { locale, messages } = useLocale();
  const authMsg = messages.auth;
  const [loading, setLoading] = useState(false);
  const [socialError, setSocialError] = useState<string | null>(null);

  const handleSocial = async (provider: "github" | "google") => {
    const providerLabel = provider === "github" ? "GitHub" : "Google";
    const fallback = `${authMsg.errors.socialFailedPrefix} ${providerLabel}.`;
    setLoading(true);
    setSocialError(null);
    try {
      const res = await authClient.signIn.social({
        provider,
        callbackURL: "/",
      });
      if (res?.error) {
        setSocialError(
          resolveAuthErrorMessage(res.error, fallback, locale, authMsg.errors)
        );
        setLoading(false);
      }
    } catch {
      setSocialError(fallback);
      setLoading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setSocialError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent closeLabel={messages.common.close}>
        <DialogHeader>
          <DialogTitle>{authMsg.title}</DialogTitle>
          <DialogDescription>
            {authMsg.descriptionPrefix}{" "}
            <strong className="font-medium text-foreground">
              {authMsg.descriptionHighlight}
            </strong>
            {authMsg.descriptionSuffix}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <SocialAuthButtons
            oauthGithub={oauthGithub}
            oauthGoogle={oauthGoogle}
            loading={loading}
            authMsg={authMsg}
            onSocial={handleSocial}
          />

          {socialError && <Alert>{socialError}</Alert>}

          {(oauthGithub || oauthGoogle) && (
            <div className="relative flex items-center py-0.5">
              <Separator className="flex-1" />
              <span className="px-3 text-xs text-muted-foreground">
                {authMsg.dividerOr}
              </span>
              <Separator className="flex-1" />
            </div>
          )}

          <Tabs defaultValue="email" className="w-full">
            <TabsList fullWidth>
              <TabsTrigger value="email">
                {authMsg.tabEmailPassword}
              </TabsTrigger>
              <TabsTrigger value="magic">{authMsg.tabMagicLink}</TabsTrigger>
            </TabsList>

            <TabsContent value="email" className="pt-3">
              <EmailPasswordTab
                mockMode={mockMode}
                loading={loading}
                locale={locale}
                authMsg={authMsg}
                setLoading={setLoading}
                onAuthSuccess={onAuthSuccess}
                onClose={() => onOpenChange(false)}
              />
            </TabsContent>

            <TabsContent value="magic" className="pt-3">
              <MagicLinkTab
                mockMode={mockMode}
                loading={loading}
                locale={locale}
                authMsg={authMsg}
                setLoading={setLoading}
              />
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  );
}
