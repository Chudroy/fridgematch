"use client";

import { useState } from "react";
import { Check, Copy, CreditCard, ShieldCheck } from "lucide-react";
import { formatTemplate, type AppMessages } from "@/lib/i18n/messages";
import { useLocale } from "@/components/locale-provider";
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
  upgradeMsg,
}: {
  isBlockedByDemoCap: boolean;
  loading: boolean;
  stripeMode: "stripe" | "mock";
  packCredits: number;
  upgradeMsg: AppMessages["upgrade"];
}): string {
  if (isBlockedByDemoCap) {
    return upgradeMsg.ctaBlocked;
  }
  if (loading) {
    return upgradeMsg.ctaOpening;
  }
  if (stripeMode === "stripe") {
    return upgradeMsg.ctaStripe;
  }
  return formatTemplate(upgradeMsg.ctaMockTemplate, { credits: packCredits });
}

function TestModeCardBox({
  copied,
  upgradeMsg,
  onCopy,
}: {
  copied: boolean;
  upgradeMsg: AppMessages["upgrade"];
  onCopy: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-background/60 p-3.5 text-xs">
      <div className="flex items-center justify-between gap-2 font-medium text-foreground">
        <span className="inline-flex items-center gap-1.5">
          <CreditCard className="h-3.5 w-3.5 text-muted-foreground" />
          {upgradeMsg.testCardTitle}
        </span>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex min-h-9 items-center gap-1 rounded-full border border-border bg-card px-3 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
        >
          {copied ? (
            <Check className="h-3 w-3 text-matcha" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
          {copied ? upgradeMsg.copied : upgradeMsg.copy}
        </button>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5 font-mono text-[11px]">
        <div className="col-span-3 rounded-lg bg-card px-2.5 py-1.5">
          {upgradeMsg.cardLabel} <strong>4242 4242 4242 4242</strong>
        </div>
        <div className="rounded-lg bg-card px-2.5 py-1.5">
          {upgradeMsg.expLabel} <strong>12/28</strong>
        </div>
        <div className="rounded-lg bg-card px-2.5 py-1.5">
          {upgradeMsg.cvcLabel} <strong>424</strong>
        </div>
        <div className="rounded-lg bg-card px-2.5 py-1.5">
          {upgradeMsg.zipLabel} <strong>42424</strong>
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
  upgradeMsg,
  onCopy,
}: {
  isTestOrMock: boolean;
  isBlockedByDemoCap: boolean;
  packCredits: number;
  copied: boolean;
  upgradeMsg: AppMessages["upgrade"];
  onCopy: () => void;
}) {
  if (!isTestOrMock) {
    return null;
  }
  if (isBlockedByDemoCap) {
    return (
      <div className="rounded-xl border border-border bg-background p-3.5 text-xs text-muted-foreground">
        {formatTemplate(upgradeMsg.demoAlreadyClaimedNotice, {
          credits: packCredits,
        })}
      </div>
    );
  }
  return (
    <TestModeCardBox
      copied={copied}
      upgradeMsg={upgradeMsg}
      onCopy={onCopy}
    />
  );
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
  const { messages } = useLocale();
  const upgradeMsg = messages.upgrade;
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
    upgradeMsg,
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
        setCheckoutError(data.error?.message ?? upgradeMsg.checkoutStartFailed);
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
      setCheckoutError(upgradeMsg.checkoutNetworkError);
    } finally {
      setLoading(false);
    }
  };

  const creditUnit =
    currentCredits === 1
      ? messages.header.creditSingular
      : messages.header.creditPlural;
  const creditVerb =
    currentCredits === 1
      ? upgradeMsg.descriptionVerbSingular
      : upgradeMsg.descriptionVerbPlural;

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
      <DialogContent className="rounded-2xl border border-border bg-card p-5 sm:max-w-md sm:p-6">
        <DialogHeader className="min-w-0 pr-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-matcha-soft px-2.5 py-0.5 text-xs font-medium text-matcha">
              {upgradeMsg.badge}
            </span>
            {isTestOrMock && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-ochre/35 bg-ochre-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ochre">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-ochre"
                />
                {stripeMode === "stripe"
                  ? upgradeMsg.modeTest
                  : upgradeMsg.modeLocalMock}
              </span>
            )}
          </div>
          <DialogTitle className="pt-1 text-lg font-medium tracking-tight">
            {formatTemplate(upgradeMsg.titleTemplate, { credits: packCredits })}
          </DialogTitle>
          <DialogDescription>
            {upgradeMsg.descriptionPrefix} {creditVerb}{" "}
            <strong className="font-medium text-foreground">
              {currentCredits} {creditUnit}
            </strong>{" "}
            {upgradeMsg.descriptionSuffix}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          <ul className="space-y-2.5 rounded-xl bg-background p-4 text-sm text-foreground/90">
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 shrink-0 text-matcha" />
              {formatTemplate(upgradeMsg.bulletLiveSearches, {
                credits: packCredits,
              })}
            </li>
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 shrink-0 text-matcha" />
              {upgradeMsg.bulletFreeRepeats}
            </li>
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 shrink-0 text-matcha" />
              {isTestOrMock
                ? upgradeMsg.bulletDemoCap
                : upgradeMsg.bulletNeverExpire}
            </li>
          </ul>

          <TestModeNotice
            isTestOrMock={isTestOrMock}
            isBlockedByDemoCap={isBlockedByDemoCap}
            packCredits={packCredits}
            copied={copied}
            upgradeMsg={upgradeMsg}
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
            onClick={() => void handleCheckout()}
            className="h-11 w-full rounded-full"
          >
            {checkoutButtonLabel}
          </Button>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5" />
            {upgradeMsg.stripeSecurityNote}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
