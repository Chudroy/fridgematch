"use client";

import { useState, type FormEvent } from "react";
import { ExternalLink, Mail } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";

interface AuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mockMode: boolean;
  oauthGithub: boolean;
  oauthGoogle: boolean;
  onAuthSuccess: () => Promise<void>;
}

function getEmailSubmitLabel(loading: boolean, mode: "signin" | "signup"): string {
  if (loading) {
    return "Please wait…";
  }
  return mode === "signup" ? "Create account (+5 free credits)" : "Sign in";
}

function InlineError({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <p
      role="alert"
      className="rounded-xl border border-terracotta/25 bg-terracotta-soft px-3.5 py-2.5 text-xs text-terracotta"
    >
      {message}
    </p>
  );
}

function GoogleBrandIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-[18px] w-[18px] shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function GitHubBrandIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-[18px] w-[18px] shrink-0 fill-current"
      aria-hidden="true"
    >
      <path d="M12 0.297C5.37 0.297 0 5.67 0 12.297c0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.385-1.335-1.755-1.335-1.755-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297 24 5.67 18.627 0.297 12 0.297z" />
    </svg>
  );
}

function SocialAuthButtons({
  oauthGithub,
  oauthGoogle,
  loading,
  onSocial,
}: {
  oauthGithub: boolean;
  oauthGoogle: boolean;
  loading: boolean;
  onSocial: (provider: "github" | "google") => Promise<void>;
}) {
  if (!oauthGithub && !oauthGoogle) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2.5">
      {oauthGoogle && (
        <button
          type="button"
          disabled={loading}
          onClick={() => onSocial("google")}
          className="inline-flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-[#dadce0] bg-white px-4 text-sm font-medium text-[#1f1f1f] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors hover:bg-[#f8f9fa] active:bg-[#f1f3f4] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <GoogleBrandIcon />
          <span>Continue with Google</span>
        </button>
      )}
      {oauthGithub && (
        <button
          type="button"
          disabled={loading}
          onClick={() => onSocial("github")}
          className="inline-flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-[#24292f] bg-[#24292f] px-4 text-sm font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-colors hover:bg-[#1b1f23] active:bg-[#15181c] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <GitHubBrandIcon />
          <span>Continue with GitHub</span>
        </button>
      )}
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
      name: name.trim() || email.split("@")[0],
      callbackURL: "/",
    });
  }
  return authClient.signIn.email({ email, password });
}

function EmailPasswordTab({
  mockMode,
  loading,
  setLoading,
  onAuthSuccess,
  onClose,
}: {
  mockMode: boolean;
  loading: boolean;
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

  const loadMockPreview = async (targetEmail: string) => {
    if (!mockMode) {
      return;
    }
    const previewRes = await fetch(
      `/api/auth/mock-magic-link?email=${encodeURIComponent(targetEmail)}`
    );
    const previewData = await previewRes.json();
    if (previewData.url) {
      setVerificationPreview(previewData.url);
    }
  };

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
          await loadMockPreview(trimmedEmail);
          return;
        }
        const fallback =
          mode === "signup"
            ? "Could not create account."
            : "Invalid email or password.";
        setFormError(res.error.message ?? fallback);
        return;
      }

      if (mode === "signup" && !res.data?.token) {
        setVerificationSentTo(trimmedEmail);
        await loadMockPreview(trimmedEmail);
        return;
      }

      await onAuthSuccess();
      onClose();
    } catch {
      setFormError("Authentication request failed. Please try again.");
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
        setFormError(res.error.message ?? "Could not resend verification email.");
        return;
      }
      await loadMockPreview(verificationSentTo);
      setResent(true);
    } catch {
      setFormError("Could not resend verification email.");
    } finally {
      setLoading(false);
    }
  };

  if (verificationSentTo) {
    return (
      <div className="space-y-3 rounded-xl border border-border bg-background p-4 text-sm">
        <p className="font-medium text-foreground">Check your inbox</p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          We sent a verification link to{" "}
          <strong className="font-medium text-foreground">
            {verificationSentTo}
          </strong>
          . Click the link to verify your email and unlock your 5 free searches.
        </p>

        <InlineError message={formError} />

        {verificationPreview && (
          <a
            href={verificationPreview}
            className="inline-flex items-center gap-1 text-xs font-medium text-matcha underline underline-offset-4"
          >
            Open local verification link
            <ExternalLink className="h-3 w-3" />
          </a>
        )}

        <div className="flex items-center justify-between pt-1 text-xs">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleResendVerification()}
            className="font-medium text-foreground underline underline-offset-4 disabled:opacity-50"
          >
            {resent ? "Resent ✓" : "Resend email"}
          </button>
          <button
            type="button"
            onClick={() => {
              setVerificationSentTo(null);
              setVerificationPreview(null);
              setFormError(null);
              setMode("signin");
            }}
            className="text-muted-foreground hover:text-foreground"
          >
            Back to sign in
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {mode === "signup" && (
        <Input
          type="text"
          placeholder="Your name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          className="h-10 rounded-xl bg-background px-3.5"
        />
      )}
      <Input
        type="email"
        required
        placeholder="chef@example.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="email"
        className="h-10 rounded-xl bg-background px-3.5"
      />
      <Input
        type="password"
        required
        minLength={8}
        placeholder="Password (min 8 characters)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete={mode === "signup" ? "new-password" : "current-password"}
        className="h-10 rounded-xl bg-background px-3.5"
      />

      <InlineError message={formError} />

      <Button
        type="submit"
        disabled={loading}
        className="h-10 w-full rounded-full"
      >
        {getEmailSubmitLabel(loading, mode)}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        {mode === "signup" ? (
          <>
            Already have an account?{" "}
            <button
              type="button"
              className="font-medium text-foreground underline underline-offset-4"
              onClick={() => {
                setFormError(null);
                setMode("signin");
              }}
            >
              Sign in
            </button>
          </>
        ) : (
          <>
            New to FridgeMatch?{" "}
            <button
              type="button"
              className="font-medium text-foreground underline underline-offset-4"
              onClick={() => {
                setFormError(null);
                setMode("signup");
              }}
            >
              Create free account
            </button>
          </>
        )}
      </p>
    </form>
  );
}

function MagicLinkTab({
  mockMode,
  loading,
  setLoading,
}: {
  mockMode: boolean;
  loading: boolean;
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
        setFormError(result.error.message ?? "Could not send magic link.");
        return;
      }

      setSentTo(trimmedEmail);

      if (mockMode) {
        const previewRes = await fetch(
          `/api/auth/mock-magic-link?email=${encodeURIComponent(trimmedEmail)}`
        );
        const previewData = await previewRes.json();
        if (previewData.url) {
          setMagicLinkPreview(previewData.url);
        }
      }
    } catch {
      setFormError("Failed to send magic link. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (sentTo) {
    return (
      <div className="space-y-3 rounded-xl border border-border bg-background p-4 text-sm">
        <p className="font-medium text-foreground">Check your inbox</p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          We sent a one-click sign-in link to{" "}
          <strong className="font-medium text-foreground">{sentTo}</strong>.
        </p>

        {magicLinkPreview && (
          <a
            href={magicLinkPreview}
            className="inline-flex items-center gap-1 text-xs font-medium text-matcha underline underline-offset-4"
          >
            Open local magic sign-in link
            <ExternalLink className="h-3 w-3" />
          </a>
        )}

        <div className="pt-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setSentTo(null);
              setMagicLinkPreview(null);
              setFormError(null);
            }}
            className="text-muted-foreground hover:text-foreground"
          >
            Use a different email
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <Input
        type="email"
        required
        placeholder="chef@example.com"
        value={magicEmail}
        onChange={(e) => setMagicEmail(e.target.value)}
        className="h-10 rounded-xl bg-background px-3.5"
      />

      <InlineError message={formError} />

      <Button
        type="submit"
        disabled={loading}
        className="h-10 w-full gap-2 rounded-full"
      >
        <Mail className="h-4 w-4" />
        {loading ? "Sending…" : "Send magic sign-in link"}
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
  const [loading, setLoading] = useState(false);
  const [socialError, setSocialError] = useState<string | null>(null);

  const handleSocial = async (provider: "github" | "google") => {
    setLoading(true);
    setSocialError(null);
    try {
      const res = await authClient.signIn.social({
        provider,
        callbackURL: "/",
      });
      if (res?.error) {
        setSocialError(
          res.error.message ?? `Could not start ${provider} sign-in.`
        );
        setLoading(false);
      }
    } catch {
      setSocialError(`Could not start ${provider} sign-in.`);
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
      <DialogContent className="rounded-2xl border border-border bg-card p-6 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-medium tracking-tight">
            Sign in to FridgeMatch
          </DialogTitle>
          <DialogDescription>
            Start with{" "}
            <strong className="font-medium text-foreground">
              5 free searches
            </strong>
            , dietary filters, and saved recipes.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <SocialAuthButtons
            oauthGithub={oauthGithub}
            oauthGoogle={oauthGoogle}
            loading={loading}
            onSocial={handleSocial}
          />

          <InlineError message={socialError} />

          {(oauthGithub || oauthGoogle) && (
            <div className="relative flex items-center py-0.5">
              <Separator className="flex-1" />
              <span className="px-3 text-xs text-muted-foreground">or</span>
              <Separator className="flex-1" />
            </div>
          )}

          <Tabs defaultValue="email" className="w-full">
            <TabsList className="grid h-9 w-full grid-cols-2 rounded-full bg-background p-1">
              <TabsTrigger value="email" className="rounded-full text-xs">
                Email &amp; Password
              </TabsTrigger>
              <TabsTrigger value="magic" className="rounded-full text-xs">
                Magic Link
              </TabsTrigger>
            </TabsList>

            <TabsContent value="email" className="pt-3">
              <EmailPasswordTab
                mockMode={mockMode}
                loading={loading}
                setLoading={setLoading}
                onAuthSuccess={onAuthSuccess}
                onClose={() => onOpenChange(false)}
              />
            </TabsContent>

            <TabsContent value="magic" className="pt-3">
              <MagicLinkTab
                mockMode={mockMode}
                loading={loading}
                setLoading={setLoading}
              />
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  );
}
