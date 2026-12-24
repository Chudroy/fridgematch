"use client";

import {
  useCallback,
  useRef,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { X } from "lucide-react";
import type { AppMessages } from "@/lib/i18n/messages";
import {
  combineDraftAndPaste,
  hasIngredientDelimiter,
  MAX_PANTRY_INGREDIENTS,
  mergeIngredientTokens,
} from "@/lib/ingredient-match";
import { cn } from "cn";
import { useLocale } from "@/components/locale-provider";
import { Chip } from "@/components/ui/chip";
import { inputFieldVariants } from "@/components/ui/input";

export const MAX_INGREDIENTS = MAX_PANTRY_INGREDIENTS;
export { mergeIngredientTokens };

interface IngredientTagInputProps {
  ingredients: string[];
  draft: string;
  onDraftChange: (value: string) => void;
  onChange: (next: string[]) => void;
  disabled?: boolean;
  onSubmitShortcut?: () => void;
}

function getPlaceholder(
  count: number,
  pantryMessages: AppMessages["pantry"]
): string {
  if (count === 0) {
    return pantryMessages.placeholderEmpty;
  }
  if (count >= MAX_INGREDIENTS) {
    return pantryMessages.placeholderMax;
  }
  return pantryMessages.placeholderMore;
}

export function IngredientTagInput({
  ingredients,
  draft,
  onDraftChange,
  onChange,
  disabled = false,
  onSubmitShortcut,
}: IngredientTagInputProps) {
  const { messages } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);

  const commitDraft = useCallback(
    (raw: string) => {
      const next = mergeIngredientTokens(ingredients, raw, MAX_INGREDIENTS);
      if (next.length !== ingredients.length) {
        onChange(next);
      }
      onDraftChange("");
    },
    [ingredients, onChange, onDraftChange]
  );

  const removeIngredient = (target: string) => {
    onChange(ingredients.filter((i) => i !== target));
  };

  const handleEnterKey = () => {
    if (draft.trim()) {
      commitDraft(draft);
      return;
    }
    if (ingredients.length > 0 && onSubmitShortcut) {
      onSubmitShortcut();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleEnterKey();
      return;
    }
    if ((e.key === "," || e.key === ";" || e.key === "Tab") && draft.trim()) {
      e.preventDefault();
      commitDraft(draft);
      return;
    }
    if (e.key === "Backspace" && draft === "" && ingredients.length > 0) {
      onChange(ingredients.slice(0, -1));
    }
  };

  const handleInputChange = (value: string) => {
    // Handle mobile keyboard clipboard pastes, voice dictation, and Android
    // soft-keyboard commas where onKeyDown / onPaste may not fire cleanly.
    if (hasIngredientDelimiter(value)) {
      commitDraft(value);
      return;
    }
    onDraftChange(value);
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text");
    if (!hasIngredientDelimiter(pasted)) {
      return;
    }
    e.preventDefault();
    const combined = combineDraftAndPaste(
      draft,
      pasted,
      e.currentTarget.selectionStart,
      e.currentTarget.selectionEnd
    );
    commitDraft(combined);
  };

  return (
    <label
      htmlFor="pantry-ingredient-input"
      className={cn(
        inputFieldVariants({ focusMode: "within" }),
        "flex min-h-[48px] cursor-text flex-wrap items-center gap-1.5 px-3 py-2"
      )}
    >
      {ingredients.map((item) => (
        <Chip
          key={item}
          tone="surface"
          size="compact"
          disabled={disabled}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            removeIngredient(item);
          }}
          aria-label={`${messages.pantry.removeIngredientPrefix} ${item}`}
          className="disabled:opacity-50"
        >
          <span>{item}</span>
          <X
            className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        </Chip>
      ))}

      {/* eslint-disable-next-line no-restricted-syntax -- Inline cursor input embedded inside composite tag field */}
      <input
        ref={inputRef}
        id="pantry-ingredient-input"
        type="text"
        value={draft}
        disabled={disabled || ingredients.length >= MAX_INGREDIENTS}
        onChange={(e) => handleInputChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={() => {
          if (draft.trim()) {
            commitDraft(draft);
          }
        }}
        placeholder={getPlaceholder(ingredients.length, messages.pantry)}
        className="min-h-9 min-w-[140px] flex-1 bg-transparent py-0.5 text-base text-foreground outline-none placeholder:text-muted-foreground/80 disabled:cursor-not-allowed sm:min-h-0 sm:text-sm"
        aria-label={messages.pantry.inputAriaLabel}
      />

      {ingredients.length >= 10 && (
        <span className="ml-auto font-mono text-[11px] text-muted-foreground">
          {ingredients.length}/{MAX_INGREDIENTS}
        </span>
      )}
    </label>
  );
}
