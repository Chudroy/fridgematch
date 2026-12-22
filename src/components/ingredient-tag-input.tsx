"use client";

import {
  useCallback,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { X } from "lucide-react";

const MAX_INGREDIENTS = 15;

interface IngredientTagInputProps {
  ingredients: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  onSubmitShortcut?: () => void;
}

function getPlaceholder(count: number): string {
  if (count === 0) {
    return "spinach, chickpeas, tomatoes...";
  }
  if (count >= MAX_INGREDIENTS) {
    return "Max 15 ingredients";
  }
  return "Add ingredient...";
}

export function IngredientTagInput({
  ingredients,
  onChange,
  disabled = false,
  onSubmitShortcut,
}: IngredientTagInputProps) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const addIngredients = useCallback(
    (raw: string) => {
      const tokens = raw
        .split(",")
        .map((t) => t.trim().toLowerCase().replace(/\s+/g, " "))
        .filter((t) => t.length > 0 && t.length <= 40);

      if (tokens.length === 0) {
        return;
      }

      const existing = new Set(ingredients.map((i) => i.toLowerCase()));
      const next = [...ingredients];

      for (const token of tokens) {
        if (next.length >= MAX_INGREDIENTS) {
          break;
        }
        if (!existing.has(token)) {
          existing.add(token);
          next.push(token);
        }
      }

      onChange(next);
      setDraft("");
    },
    [ingredients, onChange]
  );

  const removeIngredient = (target: string) => {
    onChange(ingredients.filter((i) => i !== target));
  };

  const handleEnterKey = (e: KeyboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (draft.trim()) {
      addIngredients(draft);
      return;
    }
    if (ingredients.length > 0 && onSubmitShortcut) {
      onSubmitShortcut();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      handleEnterKey(e);
      return;
    }

    if ((e.key === "," || e.key === "Tab") && draft.trim()) {
      e.preventDefault();
      addIngredients(draft);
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
      addIngredients(pasted);
    }
  };

  return (
    <div className="flex min-h-[48px] w-full flex-wrap items-center gap-1.5 rounded-md border bg-background px-3 py-2 transition-colors focus-within:border-foreground">
      {ingredients.map((item) => (
        <span
          key={item}
          className="inline-flex items-center gap-1 rounded bg-foreground px-2 py-0.5 text-xs text-background"
        >
          {item}
          <button
            type="button"
            disabled={disabled}
            onClick={() => removeIngredient(item)}
            aria-label={`Remove ${item}`}
            className="hover:opacity-70"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}

      <input
        ref={inputRef}
        type="text"
        value={draft}
        disabled={disabled || ingredients.length >= MAX_INGREDIENTS}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={() => {
          if (draft.trim()) {
            addIngredients(draft);
          }
        }}
        placeholder={getPlaceholder(ingredients.length)}
        className="min-w-[160px] flex-1 bg-transparent py-0.5 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
        aria-label="Add fridge ingredients"
      />
    </div>
  );
}
