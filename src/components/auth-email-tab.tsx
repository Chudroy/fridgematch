"use client";

import { useState, type SubmitEvent } from "react";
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

function EmailAuthForm({
  mode,
  name,
  email,
  password,
  formError,
  loading,
  authMsg,
  onNameChange,
  onEmailChange,
  onPasswordChange,
  onSwitchMode,
  onSubmit,
}: {
  mode: "signin" | "signup";
  name: string;
  email: string;
  password: string;
  formError: string | null;
  loading: boolean;
  authMsg: AppMessages["auth"];
  onNameChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSwitchMode: (nextMode: "signin" | "signup") => void;
  onSubmit: (e: SubmitEvent<HTMLFormElement>) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      {mode === "signup" && (
        <Input
          type="text"
          placeholder={authMsg.namePlaceholder}
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          autoComplete="name"
        />
      )}
      <Input
        type="email"
        required
        placeholder={authMsg.emailPlaceholder}
        value={email}
        onChange={(e) => onEmailChange(e.target.value)}
        autoComplete="email"
      />
      <Input
        type="password"
        required
        minLength={8}
        placeholder={authMsg.passwordPlaceholder}
        value={password}
        onChange={(e) => onPasswordChange(e.target.value)}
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
              onClick={() => onSwitchMode("signin")}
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
              onClick={() => onSwitchMode("signup")}
            >
              {authMsg.createFreeAccount}
            </Button>
          </>
        )}
      </p>
    </form>
  );
}

function VerificationSentView({
  verificationSentTo,
  formError,
  verificationPreview,
  loading,
  resent,
  authMsg,
  onResend,
  onBackToSignIn,
}: {
  verificationSentTo: string;
  formError: string | null;
  verificationPreview: string | null;
  loading: boolean;
  resent: boolean;
  authMsg: AppMessages["auth"];
  onResend: () => void;
  onBackToSignIn: () => void;
}) {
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
            onClick={onResend}
            className="py-2 font-medium text-foreground"
          >
            {resent ? authMsg.resent : authMsg.resendEmail}
          </Button>
          <Button
            type="button"
            variant="text"
            size="inline"
            onClick={onBackToSignIn}
            className="py-2 no-underline"
          >
            {authMsg.backToSignIn}
          </Button>
        </>
      }
    />
  );
}

export function EmailPasswordTab({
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

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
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
      <VerificationSentView
        verificationSentTo={verificationSentTo}
        formError={formError}
        verificationPreview={verificationPreview}
        loading={loading}
        resent={resent}
        authMsg={authMsg}
        onResend={() => void handleResendVerification()}
        onBackToSignIn={() => {
          setVerificationSentTo(null);
          setVerificationPreview(null);
          setFormError(null);
          setMode("signin");
        }}
      />
    );
  }

  return (
    <EmailAuthForm
      mode={mode}
      name={name}
      email={email}
      password={password}
      formError={formError}
      loading={loading}
      authMsg={authMsg}
      onNameChange={setName}
      onEmailChange={setEmail}
      onPasswordChange={setPassword}
      onSwitchMode={(nextMode) => {
        setFormError(null);
        setMode(nextMode);
      }}
      onSubmit={(e) => void handleSubmit(e)}
    />
  );
}
