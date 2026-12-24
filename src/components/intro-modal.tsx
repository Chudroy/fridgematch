"use client";

import { ArrowDown, ArrowRight, ArrowUpRight, Star } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { useLocale } from "@/components/locale-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface IntroModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTrySample: () => void;
  onStartOwn: () => void;
}

export function IntroModal({
  open,
  onOpenChange,
  onTrySample,
  onStartOwn,
}: IntroModalProps) {
  const { messages } = useLocale();
  const intro = messages.intro;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-3 rounded-2xl border border-border bg-card p-4 sm:max-w-lg sm:gap-4 sm:p-6">
        <DialogHeader className="min-w-0 gap-1.5 pr-8 sm:gap-2">
          <div className="flex items-center gap-2">
            <BrandLogo className="h-5 w-5 shrink-0" />
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground sm:text-[11px]">
              {intro.eyebrow}
            </span>
          </div>
          <DialogTitle className="pt-0.5 text-lg font-medium leading-snug tracking-tight text-foreground sm:pt-1 sm:text-xl">
            {intro.title}
          </DialogTitle>
          <DialogDescription className="text-[13px] leading-snug text-muted-foreground sm:text-sm sm:leading-relaxed">
            {intro.description}
          </DialogDescription>
        </DialogHeader>

        {/* Visual Input -> Output preview so the concept clicks in 2 seconds */}
        <div className="min-w-0 rounded-xl border border-border bg-background p-3 sm:p-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              {intro.yourFridge}
            </span>
            {intro.previewIngredients.map((item) => (
              <span
                key={item}
                className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11.5px] text-foreground sm:text-xs"
              >
                {item}
              </span>
            ))}
          </div>

          <div className="my-1.5 flex min-w-0 items-center gap-1.5 pl-1 font-mono text-[10px] text-muted-foreground sm:my-2 sm:text-[10.5px]">
            <ArrowDown className="h-3 w-3 shrink-0 text-matcha" />
            <span className="min-w-0">{intro.previewArrow}</span>
          </div>

          <div className="min-w-0 rounded-xl border border-border bg-card p-3 sm:p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="whitespace-nowrap rounded-full bg-matcha-soft px-2 py-0.5 text-[10.5px] font-medium text-matcha sm:px-2.5 sm:text-[11px]">
                {intro.previewBadge}
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-[10.5px] text-muted-foreground sm:text-[11px]">
                {intro.previewDomain} ·{" "}
                <Star className="h-2.5 w-2.5 shrink-0 fill-foreground/75 text-foreground/75" />{" "}
                4.9
              </span>
            </div>

            <div className="mt-1.5 flex items-center gap-1 text-[13px] font-medium leading-snug text-foreground sm:text-sm">
              <span>{intro.previewTitle}</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            </div>

            <div className="mt-2 flex flex-wrap gap-1 border-t border-border pt-2 sm:mt-2.5 sm:pt-2.5">
              {intro.previewIngredients.map((item) => (
                <span
                  key={item}
                  className="rounded-full bg-matcha-soft px-2 py-0.5 text-[11px] text-matcha"
                >
                  {item}
                </span>
              ))}
              <span className="rounded-full border border-dashed border-foreground/20 px-2 py-0.5 text-[11px] text-muted-foreground">
                {intro.previewMissing}
              </span>
            </div>
          </div>
        </div>

        {/* 3 short bullets */}
        <ol className="min-w-0 space-y-1.5 text-[11.5px] leading-snug sm:space-y-2 sm:text-xs">
          {intro.steps.map((step) => (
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

        {/* Dual CTA: Learn-by-doing or jump straight in */}
        <div className="flex flex-col gap-3 pt-2 sm:flex-row">
          <button
            type="button"
            onClick={onTrySample}
            className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-[13.5px] font-medium text-card transition-opacity hover:opacity-85 sm:flex-1"
          >
            <span>{intro.trySampleCta}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </button>
          <button
            type="button"
            onClick={onStartOwn}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-border bg-card px-5 py-2.5 text-[13.5px] font-medium text-foreground transition-colors hover:border-foreground/50 hover:bg-background sm:flex-1"
          >
            {intro.startOwnCta}
          </button>
        </div>

        <p className="text-center text-[11px] text-muted-foreground">
          {intro.footnote}
        </p>
      </DialogContent>
    </Dialog>
  );
}
