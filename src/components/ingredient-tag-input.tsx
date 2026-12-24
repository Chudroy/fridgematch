"use client";

import {
  useCallback,
  useRef,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { X } from "lucide-react";
import type { AppMessages } from "@/lib/i18n/messages";
import { useLocale } from "@/components/locale-provider";

export const MAX_INGREDIENTS = 15;

export function mergeIngredientTokens(
  existing: string[],
  raw: string
): string[] {
  const tokens = raw
    .split(",")
    .map((t) => t.trim().toLowerCase().replace(/\s+/g, " "))
    .filter((t) => t.length > 0 && t.length <= 40);

  if (tokens.length === 0) {
    return existing;
  }

  const seen = new Set(existing.map((i) => i.toLowerCase()));
  const next = [...existing];

  for (const token of tokens) {
    if (next.length >= MAX_INGREDIENTS) {
      break;
    }
    if (!seen.has(token)) {
      seen.add(token);
      next.push(token);
    }
  }

  return next;
}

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
      const next = mergeIngredientTokens(ingredients, raw);
      if (next !== ingredients) {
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
    if ((e.key === "," || e.key === "Tab") && draft.trim()) {
      e.preventDefault();
      commitDraft(draft);
      return;
    }
    if (e.key === "Backspace" && draft === "" && ingredients.length > 0) {
      onChange(ingredients.slice(0, -1));
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text");
    if (pasted.includes(",")) {
      e.preventDefault();
      commitDraft(pasted);
    }
  };

  return (
    <label
      htmlFor="pantry-ingredient-input"
      className="flex min-h-[48px] w-full cursor-text flex-wrap items-center gap-1.5 rounded-xl border border-transparent bg-background px-3 py-2 transition-colors focus-within:border-foreground/50 focus-within:bg-white"
    >
      {ingredients.map((item) => (
        <span
          key={item}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 text-[13px] text-foreground"
        >
          {item}
          <button
            type="button"
            disabled={disabled}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              removeIngredient(item);
            }}
            aria-label={`${messages.pantry.removeIngredientPrefix} ${item}`}
            className="text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}

      <input
        ref={inputRef}
        id="pantry-ingredient-input"
        type="text"
        value={draft}
        disabled={disabled || ingredients.length >= MAX_INGREDIENTS}
        onChange={(e) => onDraftChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={() => {
          if (draft.trim()) {
            commitDraft(draft);
          }
        }}
        placeholder={getPlaceholder(ingredients.length, messages.pantry)}
        className="min-w-[140px] flex-1 bg-transparent py-0.5 text-sm text-foreground outline-none placeholder:text-muted-foreground/80 disabled:cursor-not-allowed"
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
