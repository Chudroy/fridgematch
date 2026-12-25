"use client";

import { ArrowDown, ArrowRight, ArrowUpRight, Star } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { useLocale } from "@/components/locale-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SectionLabel } from "@/components/ui/section-label";
import { StepList } from "@/components/ui/step-list";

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
      <DialogContent size="lg" closeLabel={messages.common.close}>
        <DialogHeader>
          <div className="flex items-center gap-2">
            <BrandLogo className="h-5 w-5 shrink-0" />
            <SectionLabel as="span" className="sm:text-[11px]">
              {intro.eyebrow}
            </SectionLabel>
          </div>
          <DialogTitle className="pt-0.5 sm:pt-1 sm:text-xl">
            {intro.title}
          </DialogTitle>
          <DialogDescription>{intro.description}</DialogDescription>
        </DialogHeader>

        {/* Visual Input -> Output preview so the concept clicks in 2 seconds */}
        <div className="min-w-0 rounded-xl border border-border bg-background p-3 sm:p-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <SectionLabel as="span" className="mr-1 text-[10px]">
              {intro.yourFridge}
            </SectionLabel>
            {intro.previewIngredients.map((item) => (
              <Badge
                key={item}
                variant="neutral"
                className="text-[11.5px] sm:text-xs"
              >
                {item}
              </Badge>
            ))}
          </div>

          <div className="my-1.5 flex min-w-0 items-center gap-1.5 pl-1 font-mono text-[10px] text-muted-foreground sm:my-2 sm:text-[10.5px]">
            <ArrowDown className="h-3 w-3 shrink-0 text-matcha" />
            <span className="min-w-0">{intro.previewArrow}</span>
          </div>

          <div className="min-w-0 rounded-xl border border-border bg-card p-3 sm:p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <Badge
                variant="matcha"
                className="px-2 text-[10.5px] sm:px-2.5 sm:text-[11px]"
              >
                {intro.previewBadge}
              </Badge>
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
                <Badge
                  key={item}
                  variant="matcha"
                  className="px-2 text-[11px] font-normal"
                >
                  {item}
                </Badge>
              ))}
              <Badge variant="dashed" className="px-2 text-[11px]">
                {intro.previewMissing}
              </Badge>
            </div>
          </div>
        </div>

        {/* 3 short bullets */}
        <StepList steps={intro.steps} />

        {/* Dual CTA: Learn-by-doing or jump straight in */}
        <div className="flex flex-col gap-3 pt-2 sm:flex-row">
          <Button
            type="button"
            size="lg"
            onClick={onTrySample}
            className="w-full gap-1.5 sm:flex-1"
          >
            <span>{intro.trySampleCta}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </Button>
          <Button
            type="button"
            variant="surface"
            size="lg"
            onClick={onStartOwn}
            className="w-full sm:flex-1"
          >
            {intro.startOwnCta}
          </Button>
        </div>

        <p className="text-center text-[11px] text-muted-foreground">
          {intro.footnote}
        </p>
      </DialogContent>
    </Dialog>
  );
}
