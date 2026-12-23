"use client";

import { useState } from "react";
import { Check, Copy, CreditCard, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface UpgradeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stripeMode: "stripe" | "mock";
  stripeTestMode?: boolean;
  testTopUpClaimed?: boolean;
  packCredits?: number;
  currentCredits: number;
  onCreditsUpdated: (newCredits: number, claimedTestTopUp?: boolean) => void;
}

function getCheckoutButtonLabel({
  isBlockedByDemoCap,
  loading,
  stripeMode,
  packCredits,
}: {
  isBlockedByDemoCap: boolean;
  loading: boolean;
  stripeMode: "stripe" | "mock";
  packCredits: number;
}): string {
  if (isBlockedByDemoCap) {
    return "Demo top-up already claimed";
  }
  if (loading) {
    return "Opening checkout…";
  }
  if (stripeMode === "stripe") {
    return "Continue to Stripe ($5)";
  }
  return `Simulate $5 Top-Up (+${packCredits} Credits)`;
}

function TestModeCardBox({
  copied,
  onCopy,
}: {
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-background/60 p-3.5 text-xs">
      <div className="flex items-center justify-between gap-2 font-medium text-foreground">
        <span className="inline-flex items-center gap-1.5">
          <CreditCard className="h-3.5 w-3.5 text-muted-foreground" />
          Test card details
        </span>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
        >
          {copied ? (
            <Check className="h-3 w-3 text-matcha" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5 font-mono text-[11px]">
        <div className="col-span-3 rounded-lg bg-card px-2.5 py-1.5">
          Card: <strong>4242 4242 4242 4242</strong>
        </div>
        <div className="rounded-lg bg-card px-2.5 py-1.5">
          Exp: <strong>12/28</strong>
        </div>
        <div className="rounded-lg bg-card px-2.5 py-1.5">
          CVC: <strong>424</strong>
        </div>
        <div className="rounded-lg bg-card px-2.5 py-1.5">
          ZIP: <strong>42424</strong>
        </div>
      </div>
    </div>
  );
}

function TestModeNotice({
  isTestOrMock,
  isBlockedByDemoCap,
  packCredits,
  copied,
  onCopy,
}: {
  isTestOrMock: boolean;
  isBlockedByDemoCap: boolean;
  packCredits: number;
  copied: boolean;
  onCopy: () => void;
}) {
  if (!isTestOrMock) {
    return null;
  }
  if (isBlockedByDemoCap) {
    return (
      <div className="rounded-xl border border-border bg-background p-3.5 text-xs text-muted-foreground">
        This account has already completed its one-time Stripe Test Mode top-up
        (+{packCredits} credits). Cached repeat searches remain free to use
        anytime.
      </div>
    );
  }
  return <TestModeCardBox copied={copied} onCopy={onCopy} />;
}

export function UpgradeModal({
  open,
  onOpenChange,
  stripeMode,
  stripeTestMode = false,
  testTopUpClaimed = false,
  packCredits = 10,
  currentCredits,
  onCreditsUpdated,
}: UpgradeModalProps) {
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const isTestOrMock = stripeMode === "mock" || stripeTestMode;
  const isBlockedByDemoCap = isTestOrMock && testTopUpClaimed;
  const checkoutButtonLabel = getCheckoutButtonLabel({
    isBlockedByDemoCap,
    loading,
    stripeMode,
    packCredits,
  });

  const copyTestCard = async () => {
    try {
      await navigator.clipboard.writeText("4242424242424242");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable; card number is already shown verbatim below
    }
  };

  const handleCheckout = async () => {
    if (isBlockedByDemoCap) {
      return;
    }
    setLoading(true);
    setCheckoutError(null);
    try {
      const res = await fetch("/api/checkout", { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        if (res.status === 409) {
          onCreditsUpdated(currentCredits, true);
        }
        setCheckoutError(data.error?.message ?? "Could not start checkout.");
        return;
      }

      if (data.mode === "stripe" && data.url) {
        window.location.href = data.url;
        return;
      }

      if (data.mode === "mock" && typeof data.creditsRemaining === "number") {
        onCreditsUpdated(data.creditsRemaining, true);
        onOpenChange(false);
      }
    } catch {
      setCheckoutError("Network error while starting checkout. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setCheckoutError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="rounded-2xl border border-border bg-card p-6 sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-matcha-soft px-2.5 py-0.5 text-xs font-medium text-matcha">
              Chef Pack
            </span>
            {isTestOrMock && (
              <span className="rounded-full border border-border px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                {stripeMode === "stripe" ? "Test mode" : "Local mock"}
              </span>
            )}
          </div>
          <DialogTitle className="pt-1 text-lg font-medium tracking-tight">
            {packCredits} recipe searches for $5
          </DialogTitle>
          <DialogDescription>
            You have{" "}
            <strong className="font-medium text-foreground">
              {currentCredits} {currentCredits === 1 ? "credit" : "credits"}
            </strong>{" "}
            remaining. Each new search uses 1 credit; repeat searches stay free.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          <ul className="space-y-2.5 rounded-xl bg-background p-4 text-sm text-foreground/90">
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 shrink-0 text-matcha" />
              {packCredits} live recipe searches across the web
            </li>
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 shrink-0 text-matcha" />
              Repeat searches stay free for 7 days
            </li>
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 shrink-0 text-matcha" />
              {isTestOrMock
                ? "One-time demo top-up per account (no real charge)"
                : "One-time top-up — credits never expire"}
            </li>
          </ul>

          <TestModeNotice
            isTestOrMock={isTestOrMock}
            isBlockedByDemoCap={isBlockedByDemoCap}
            packCredits={packCredits}
            copied={copied}
            onCopy={() => void copyTestCard()}
          />

          {checkoutError && (
            <p
              role="alert"
              className="rounded-xl border border-terracotta/25 bg-terracotta-soft px-3.5 py-2.5 text-xs text-terracotta"
            >
              {checkoutError}
            </p>
          )}

          <Button
            type="button"
            disabled={loading || isBlockedByDemoCap}
            onClick={handleCheckout}
            className="h-10 w-full rounded-full"
          >
            {checkoutButtonLabel}
          </Button>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5" />
            Secure one-time checkout via Stripe
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
