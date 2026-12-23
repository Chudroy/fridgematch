"use client";

import { ArrowDown, ArrowRight, ArrowUpRight, Star } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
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

const HOW_IT_WORKS_STEPS = [
  {
    num: "01",
    title: "Add what you have",
    detail: "Type ingredients or tap quick staples in your pantry.",
  },
  {
    num: "02",
    title: "Real web recipes only",
    detail: "Verified links, ratings, and cook times — never invented AI recipes.",
  },
  {
    num: "03",
    title: "Ranked by fewest missing",
    detail: "See at a glance what you can cook tonight and what’s missing.",
  },
] as const;

export function IntroModal({
  open,
  onOpenChange,
  onTrySample,
  onStartOwn,
}: IntroModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl border border-border bg-card p-6 sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <BrandLogo className="h-5 w-5 shrink-0" />
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              How FridgeMatch works
            </span>
          </div>
          <DialogTitle className="pt-1 text-xl font-medium tracking-tight text-foreground">
            Turn leftover ingredients into real recipes.
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Tell us what’s sitting in your fridge and we’ll find real recipes
            from across the web, ranked by what you already have.
          </DialogDescription>
        </DialogHeader>

        {/* Visual Input -> Output preview so the concept clicks in 2 seconds */}
        <div className="rounded-xl border border-border bg-background p-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Your fridge
            </span>
            {["spinach", "chickpeas", "tomatoes"].map((item) => (
              <span
                key={item}
                className="rounded-full border border-border bg-card px-2.5 py-0.5 text-xs text-foreground"
              >
                {item}
              </span>
            ))}
          </div>

          <div className="my-2 flex items-center gap-1.5 pl-1 font-mono text-[10.5px] text-muted-foreground">
            <ArrowDown className="h-3 w-3 text-matcha" />
            <span>Ranked from real recipe sites</span>
          </div>

          <div className="rounded-xl border border-border bg-card p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-matcha-soft px-2.5 py-0.5 text-[11px] font-medium text-matcha">
                83% match · missing 1
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                smittenkitchen.com ·{" "}
                <Star className="h-2.5 w-2.5 fill-foreground/75 text-foreground/75" />{" "}
                4.9
              </span>
            </div>

            <div className="mt-1.5 flex items-center gap-1 text-sm font-medium text-foreground">
              <span>Crisp Chickpeas with Wilted Spinach &amp; Tomatoes</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1 border-t border-border pt-2.5">
              {["spinach", "chickpeas", "tomatoes"].map((item) => (
                <span
                  key={item}
                  className="rounded-full bg-matcha-soft px-2 py-0.5 text-[11px] text-matcha"
                >
                  {item}
                </span>
              ))}
              <span className="rounded-full border border-dashed border-foreground/20 px-2 py-0.5 text-[11px] text-muted-foreground">
                + lemon
              </span>
            </div>
          </div>
        </div>

        {/* 3 short bullets */}
        <ol className="space-y-2 text-xs">
          {HOW_IT_WORKS_STEPS.map((step) => (
            <li key={step.num} className="flex items-baseline gap-2.5">
              <span className="font-mono text-[11px] text-muted-foreground">
                {step.num}
              </span>
              <p className="text-muted-foreground">
                <strong className="font-medium text-foreground">
                  {step.title}
                </strong>{" "}
                — {step.detail}
              </p>
            </li>
          ))}
        </ol>

        {/* Dual CTA: Learn-by-doing or jump straight in */}
        <div className="flex flex-col gap-2 pt-1 sm:flex-row">
          <button
            type="button"
            onClick={onTrySample}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-[13.5px] font-medium text-card transition-opacity hover:opacity-85"
          >
            <span>Try a sample fridge</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onStartOwn}
            className="inline-flex h-10 flex-1 items-center justify-center rounded-full border border-border bg-card px-5 text-[13.5px] font-medium text-foreground transition-colors hover:border-foreground/50 hover:bg-background"
          >
            Use my own fridge
          </button>
        </div>

        <p className="text-center text-[11px] text-muted-foreground">
          3 free searches/day without an account · Sign in free for 5 credits,
          dietary filters &amp; saved recipes.
        </p>
      </DialogContent>
    </Dialog>
  );
}
