"use client";

import * as React from "react";
import { Check, Copy, CreditCard, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

interface UpgradeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stripeMode: "stripe" | "mock";
  currentCredits: number;
  onCreditsUpdated: (newCredits: number) => void;
}

export function UpgradeModal({
  open,
  onOpenChange,
  stripeMode,
  currentCredits,
  onCreditsUpdated,
}: UpgradeModalProps) {
  const [loading, setLoading] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const copyTestCard = async () => {
    try {
      await navigator.clipboard.writeText("4242424242424242");
      setCopied(true);
      toast.success("Copied Stripe test card number");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.info("Test card: 4242 4242 4242 4242");
    }
  };

  const handleCheckout = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/checkout", { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error?.message ?? "Could not start checkout.");
        return;
      }

      if (data.mode === "stripe" && data.url) {
        window.location.href = data.url;
        return;
      }

      if (data.mode === "mock" && typeof data.creditsRemaining === "number") {
        onCreditsUpdated(data.creditsRemaining);
        toast.success(
          `Mock Checkout complete! +${data.creditsAdded} credits added (recorded in Postgres stripe_events).`
        );
        onOpenChange(false);
      }
    } catch {
      toast.error("Network error while starting checkout.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-white">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Badge className="bg-emerald-100 text-emerald-900 border border-emerald-200">
              <Sparkles className="mr-1 h-3 w-3" />
              Chef Pack
            </Badge>
            <Badge variant="outline" className="font-mono text-[11px]">
              {stripeMode === "stripe" ? "Stripe Test Mode" : "Mock Checkout Mode"}
            </Badge>
          </div>
          <DialogTitle className="pt-1 text-xl font-bold">
            Top up 50 Search Credits — $5
          </DialogTitle>
          <DialogDescription>
            You currently have <strong>{currentCredits} credits</strong>. Live web
            searches use 1 credit; cached repeat searches are always free.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <ul className="space-y-2 rounded-xl border border-border/80 bg-muted/30 p-3.5 text-sm">
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600" />
              50 live web + schema-validated AI recipe searches
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600" />
              Unlimited free cache-hit repeat searches (7-day TTL)
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600" />
              Transactional idempotent fulfillment via{" "}
              <code className="rounded bg-muted px-1 text-xs">stripe_events</code>
            </li>
          </ul>

          {/* Explicit Stripe Test Card details for reviewers & hiring managers */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
            <div className="flex items-center justify-between gap-2 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <CreditCard className="h-4 w-4 text-amber-700" />
                Reviewer Test Card (Stripe Test Mode)
              </span>
              <button
                type="button"
                onClick={copyTestCard}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-[11px]">
              <div className="col-span-3 rounded bg-white/90 px-2 py-1 border border-amber-200/70">
                Card: <strong>4242 4242 4242 4242</strong>
              </div>
              <div className="rounded bg-white/90 px-2 py-1 border border-amber-200/70">
                Exp: <strong>12/28</strong>
              </div>
              <div className="rounded bg-white/90 px-2 py-1 border border-amber-200/70">
                CVC: <strong>424</strong>
              </div>
              <div className="rounded bg-white/90 px-2 py-1 border border-amber-200/70">
                ZIP: <strong>42424</strong>
              </div>
            </div>
            {stripeMode === "mock" && (
              <p className="mt-2 text-[11px] text-amber-800">
                Running in local mock billing mode (no <code>STRIPE_SECRET_KEY</code>{" "}
                set). Clicking below simulates webhook fulfillment inside a real
                Postgres transaction.
              </p>
            )}
          </div>

          <Button
            type="button"
            disabled={loading}
            onClick={handleCheckout}
            className="w-full h-11 text-sm font-semibold"
          >
            {loading
              ? "Processing..."
              : stripeMode === "stripe"
                ? "Continue to Stripe Checkout ($5)"
                : "Simulate $5 Chef Pack Top-Up (+50 Credits)"}
          </Button>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Protected by Stripe signature verification &amp; DB idempotency
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
