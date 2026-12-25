"use client";

import { Camera, Check, Copy } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import { Alert } from "@/components/ui/alert";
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
import { useCopyToClipboard } from "@/components/ui/use-copy-to-clipboard";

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
  const { copied, copyError, copy, reset } = useCopyToClipboard();

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      reset();
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="lg" closeLabel={messages.common.close}>
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 shrink-0 text-matcha" />
            <SectionLabel as="span" className="sm:text-[11px]">
              {fridgePrompt.eyebrow}
            </SectionLabel>
          </div>
          <DialogTitle className="pt-0.5 sm:pt-1 sm:text-xl">
            {fridgePrompt.title}
          </DialogTitle>
          <DialogDescription>{fridgePrompt.description}</DialogDescription>
        </DialogHeader>

        <StepList steps={fridgePrompt.steps} />

        <div className="min-w-0 rounded-xl border border-border bg-background p-3.5">
          <SectionLabel className="text-[10px]">
            {fridgePrompt.promptLabel}
          </SectionLabel>
          <p className="mt-1.5 select-all break-words font-mono text-xs leading-relaxed text-foreground">
            {fridgePrompt.promptText}
          </p>
        </div>

        <Button
          type="button"
          size="lg"
          onClick={() => void copy(fridgePrompt.promptText)}
          className="w-full gap-1.5"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Copy className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{copied ? fridgePrompt.copiedCta : fridgePrompt.copyCta}</span>
        </Button>

        {copyError && (
          <Alert className="text-center">{fridgePrompt.copyError}</Alert>
        )}
      </DialogContent>
    </Dialog>
  );
}
