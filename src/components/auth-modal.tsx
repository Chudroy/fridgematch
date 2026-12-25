"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { EmailPasswordTab } from "@/components/auth-email-tab";
import { resolveAuthErrorMessage } from "@/components/auth-helpers";
import { MagicLinkTab } from "@/components/auth-magic-link-tab";
import { SocialAuthButtons } from "@/components/auth-social-buttons";
import { useLocale } from "@/components/locale-provider";
import { Alert } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
