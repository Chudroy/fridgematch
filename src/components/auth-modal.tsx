"use client";

import * as React from "react";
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

export function AuthModal({
  open,
  onOpenChange,
  mockMode,
  oauthGithub,
  oauthGoogle,
  onAuthSuccess,
  onTryDemo,
}: AuthModalProps) {
  const [mode, setMode] = React.useState<"signin" | "signup">("signup");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [name, setName] = React.useState("");
  const [magicEmail, setMagicEmail] = React.useState("");
  const [magicLinkPreview, setMagicLinkPreview] = React.useState<string | null>(
    null
  );
  const [loading, setLoading] = React.useState(false);

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!magicEmail.trim()) return;
    setLoading(true);
    setMagicLinkPreview(null);
    try {
      const result = await authClient.signIn.magicLink({
        email: magicEmail.trim(),
        callbackURL: "/",
      });
      if (result.error) {
        toast.error(result.error.message ?? "Could not send magic link.");
        return;
      }

      toast.success("Magic link generated! Check your inbox.");

      if (mockMode) {
        const previewRes = await fetch(
          `/api/auth/mock-magic-link?email=${encodeURIComponent(magicEmail.trim())}`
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

  const handleEmailPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setLoading(true);
    try {
      if (mode === "signup") {
        const res = await authClient.signUp.email({
          email: email.trim(),
          password,
          name: name.trim() || email.split("@")[0],
        });
        if (res.error) {
          toast.error(res.error.message ?? "Could not create account.");
          return;
        }
        toast.success("Account created! You received 5 starter search credits.");
      } else {
        const res = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (res.error) {
          toast.error(res.error.message ?? "Invalid email or password.");
          return;
        }
        toast.success("Welcome back!");
      }

      await onAuthSuccess();
      onOpenChange(false);
    } catch {
      toast.error("Authentication request failed.");
    } finally {
      setLoading(false);
    }
  };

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
      <DialogContent className="sm:max-w-md bg-white">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">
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
            variant="secondary"
            disabled={loading}
            onClick={async () => {
              onOpenChange(false);
              await onTryDemo();
            }}
            className="w-full justify-center gap-2 border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
          >
            <Sparkles className="h-4 w-4 text-emerald-700" />
            Skip Signup — Try Sample Fridge (1-Click Demo)
          </Button>

          {(oauthGithub || oauthGoogle) && (
            <div className="grid grid-cols-2 gap-2">
              {oauthGithub && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={loading}
                  onClick={() => handleSocial("github")}
                >
                  Continue with GitHub
                </Button>
              )}
              {oauthGoogle && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={loading}
                  onClick={() => handleSocial("google")}
                >
                  Continue with Google
                </Button>
              )}
            </div>
          )}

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
              <form onSubmit={handleEmailPassword} className="space-y-3">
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
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                />

                <Button type="submit" disabled={loading} className="w-full">
                  {loading
                    ? "Please wait..."
                    : mode === "signup"
                      ? "Create Account (+5 Free Credits)"
                      : "Sign In"}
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
            </TabsContent>

            <TabsContent value="magic" className="pt-3">
              <form onSubmit={handleMagicLink} className="space-y-3">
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
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
                    <p className="font-semibold">Local Mock Mode Preview:</p>
                    <p className="mt-1 text-emerald-800">
                      No email provider configured yet, so click below to sign in
                      directly:
                    </p>
                    <a
                      href={magicLinkPreview}
                      className="mt-2 inline-flex items-center gap-1 font-semibold text-emerald-700 underline"
                    >
                      Open Magic Sign-In Link
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </form>
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  );
}
