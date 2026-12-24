"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Check, Copy } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface FridgePromptModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function FridgePromptModal({
  open,
  onOpenChange,
}: FridgePromptModalProps) {
  const { messages } = useLocale();
  const fridgePrompt = messages.fridgePrompt;
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearResetTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearResetTimer();
    };
  }, []);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      clearResetTimer();
      setCopied(false);
      setCopyError(false);
    }
    onOpenChange(nextOpen);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fridgePrompt.promptText);
      clearResetTimer();
      setCopyError(false);
      setCopied(true);
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 2000);
    } catch {
      clearResetTimer();
      setCopied(false);
      setCopyError(true);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="gap-3 rounded-2xl border border-border bg-card p-4 sm:max-w-lg sm:gap-4 sm:p-6">
        <DialogHeader className="min-w-0 gap-1.5 pr-8 sm:gap-2">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 shrink-0 text-matcha" />
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground sm:text-[11px]">
              {fridgePrompt.eyebrow}
            </span>
          </div>
          <DialogTitle className="pt-0.5 text-lg font-medium leading-snug tracking-tight text-foreground sm:pt-1 sm:text-xl">
            {fridgePrompt.title}
          </DialogTitle>
          <DialogDescription className="text-[13px] leading-snug text-muted-foreground sm:text-sm sm:leading-relaxed">
            {fridgePrompt.description}
          </DialogDescription>
        </DialogHeader>

        <ol className="min-w-0 space-y-1.5 text-[11.5px] leading-snug sm:space-y-2 sm:text-xs">
          {fridgePrompt.steps.map((step) => (
            <li key={step.num} className="flex min-w-0 items-baseline gap-2.5">
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                {step.num}
              </span>
              <p className="min-w-0 text-muted-foreground">
                <strong className="font-medium text-foreground">
                  {step.title}
                </strong>{" "}
                — {step.detail}
              </p>
            </li>
          ))}
        </ol>

        <div className="min-w-0 rounded-xl border border-border bg-background p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            {fridgePrompt.promptLabel}
          </p>
          <p className="mt-1.5 select-all break-words font-mono text-xs leading-relaxed text-foreground">
            {fridgePrompt.promptText}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void handleCopy();
          }}
          className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-[13.5px] font-medium text-card transition-opacity hover:opacity-85"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Copy className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{copied ? fridgePrompt.copiedCta : fridgePrompt.copyCta}</span>
        </button>

        {copyError && (
          <p role="alert" className="text-center text-xs text-terracotta">
            {fridgePrompt.copyError}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
