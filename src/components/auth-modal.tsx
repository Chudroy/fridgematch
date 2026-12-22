"use client";

import { useState, type FormEvent } from "react";
import { ExternalLink, Mail, Sparkles } from "lucide-react";
import { toast } from "sonner";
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
  onTryDemo: () => Promise<void>;
}

function getEmailSubmitLabel(loading: boolean, mode: "signin" | "signup"): string {
  if (loading) {
    return "Please wait...";
  }
  return mode === "signup" ? "Create Account (+5 Free Credits)" : "Sign In";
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
    <div className="grid grid-cols-2 gap-2">
      {oauthGithub && (
        <Button
          type="button"
          variant="outline"
          disabled={loading}
          onClick={() => onSocial("github")}
        >
          Continue with GitHub
        </Button>
      )}
      {oauthGoogle && (
        <Button
          type="button"
          variant="outline"
          disabled={loading}
          onClick={() => onSocial("google")}
        >
          Continue with Google
        </Button>
      )}
    </div>
  );
}

function EmailPasswordTab({
  loading,
  setLoading,
  onAuthSuccess,
  onClose,
}: {
  loading: boolean;
  setLoading: (value: boolean) => void;
  onAuthSuccess: () => Promise<void>;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"signin" | "signup">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      return;
    }

    setLoading(true);
    try {
      const trimmedEmail = email.trim();
      const res =
        mode === "signup"
          ? await authClient.signUp.email({
              email: trimmedEmail,
              password,
              name: name.trim() || trimmedEmail.split("@")[0],
            })
          : await authClient.signIn.email({
              email: trimmedEmail,
              password,
            });

      if (res.error) {
        const fallback =
          mode === "signup"
            ? "Could not create account."
            : "Invalid email or password.";
        toast.error(res.error.message ?? fallback);
        return;
      }

      toast.success(
        mode === "signup"
          ? "Account created! You received 5 starter search credits."
          : "Welcome back!"
      );
      await onAuthSuccess();
      onClose();
    } catch {
      toast.error("Authentication request failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {mode === "signup" && (
        <Input
          type="text"
          placeholder="Your name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
        />
      )}
      <Input
        type="email"
        required
        placeholder="chef@example.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="email"
      />
      <Input
        type="password"
        required
        minLength={8}
        placeholder="Password (min 8 chars)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete={mode === "signup" ? "new-password" : "current-password"}
      />

      <Button type="submit" disabled={loading} className="w-full">
        {getEmailSubmitLabel(loading, mode)}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        {mode === "signup" ? (
          <>
            Already have an account?{" "}
            <button
              type="button"
              className="font-semibold text-primary underline"
              onClick={() => setMode("signin")}
            >
              Sign in
            </button>
          </>
        ) : (
          <>
            New to FridgeMatch?{" "}
            <button
              type="button"
              className="font-semibold text-primary underline"
              onClick={() => setMode("signup")}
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
  const [magicLinkPreview, setMagicLinkPreview] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedEmail = magicEmail.trim();
    if (!trimmedEmail) {
      return;
    }

    setLoading(true);
    setMagicLinkPreview(null);
    try {
      const result = await authClient.signIn.magicLink({
        email: trimmedEmail,
        callbackURL: "/",
      });
      if (result.error) {
        toast.error(result.error.message ?? "Could not send magic link.");
        return;
      }

      toast.success("Magic link generated! Check your inbox.");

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
      toast.error("Failed to send magic link.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <Input
        type="email"
        required
        placeholder="chef@example.com"
        value={magicEmail}
        onChange={(e) => setMagicEmail(e.target.value)}
      />
      <Button type="submit" disabled={loading} className="w-full gap-2">
        <Mail className="h-4 w-4" />
        {loading ? "Sending..." : "Send Magic Sign-In Link"}
      </Button>

      {magicLinkPreview && (
        <div className="rounded-md border bg-muted p-3 text-xs">
          <p className="font-semibold">Local Mock Mode Preview</p>
          <p className="mt-1 text-muted-foreground">
            No email provider configured yet. Click below to sign in directly:
          </p>
          <a
            href={magicLinkPreview}
            className="mt-2 inline-flex items-center gap-1 font-medium underline"
          >
            Open Magic Sign-In Link
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}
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
  onTryDemo,
}: AuthModalProps) {
  const [loading, setLoading] = useState(false);

  const handleSocial = async (provider: "github" | "google") => {
    setLoading(true);
    try {
      await authClient.signIn.social({
        provider,
        callbackURL: "/",
      });
    } catch {
      toast.error(`Could not start ${provider} sign-in.`);
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">
            Sign in to FridgeMatch
          </DialogTitle>
          <DialogDescription>
            New accounts get <strong>5 free search credits</strong>, dietary
            filters, and saved recipe bookmarks.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Button
            type="button"
            variant="outline"
            disabled={loading}
            onClick={async () => {
              onOpenChange(false);
              await onTryDemo();
            }}
            className="w-full justify-center gap-2"
          >
            <Sparkles className="h-4 w-4" />
            Skip Signup — Try Sample Fridge (1-Click Demo)
          </Button>

          <SocialAuthButtons
            oauthGithub={oauthGithub}
            oauthGoogle={oauthGoogle}
            loading={loading}
            onSocial={handleSocial}
          />

          <div className="relative flex items-center py-1">
            <Separator className="flex-1" />
            <span className="px-2 text-xs text-muted-foreground">or</span>
            <Separator className="flex-1" />
          </div>

          <Tabs defaultValue="email" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="email">Email &amp; Password</TabsTrigger>
              <TabsTrigger value="magic">Magic Link</TabsTrigger>
            </TabsList>

            <TabsContent value="email" className="pt-3">
              <EmailPasswordTab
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
