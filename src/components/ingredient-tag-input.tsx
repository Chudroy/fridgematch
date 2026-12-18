"use client";

import * as React from "react";
import { Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";

const MAX_INGREDIENTS = 15;

const QUICK_SUGGESTIONS = [
  "spinach",
  "chickpeas",
  "tomatoes",
  "eggs",
  "chicken",
  "garlic",
  "rice",
  "avocado",
  "pasta",
  "salmon",
];

interface IngredientTagInputProps {
  ingredients: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  onSubmitShortcut?: () => void;
}

export function IngredientTagInput({
  ingredients,
  onChange,
  disabled = false,
  onSubmitShortcut,
}: IngredientTagInputProps) {
  const [draft, setDraft] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);

  const addIngredients = React.useCallback(
    (raw: string) => {
      const tokens = raw
        .split(",")
        .map((t) => t.trim().toLowerCase().replace(/\s+/g, " "))
        .filter((t) => t.length > 0 && t.length <= 40);

      if (tokens.length === 0) return;

      const existing = new Set(ingredients.map((i) => i.toLowerCase()));
      const next = [...ingredients];

      for (const token of tokens) {
        if (next.length >= MAX_INGREDIENTS) break;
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (draft.trim()) {
        addIngredients(draft);
      } else if (ingredients.length > 0 && onSubmitShortcut) {
        onSubmitShortcut();
      }
      return;
    }

    if (e.key === "," || e.key === "Tab") {
      if (draft.trim()) {
        e.preventDefault();
        addIngredients(draft);
      }
      return;
    }

    if (e.key === "Backspace" && draft === "" && ingredients.length > 0) {
      onChange(ingredients.slice(0, -1));
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text");
    if (pasted.includes(",")) {
      e.preventDefault();
      addIngredients(pasted);
    }
  };

  const unusedSuggestions = QUICK_SUGGESTIONS.filter(
    (item) => !ingredients.includes(item)
  ).slice(0, 7);

  return (
    <div className="space-y-2.5">
      <div
        onClick={() => inputRef.current?.focus()}
        className="flex min-h-[54px] w-full flex-wrap items-center gap-2 rounded-xl border border-border bg-white px-3 py-2 shadow-xs transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20"
      >
        {ingredients.map((item) => (
          <Badge
            key={item}
            variant="secondary"
            className="gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-sm font-medium text-emerald-900 border border-emerald-200/80"
          >
            <span>{item}</span>
            <button
              type="button"
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                removeIngredient(item);
              }}
              aria-label={`Remove ${item}`}
              className="rounded-full p-0.5 text-emerald-700 hover:bg-emerald-200/70 hover:text-emerald-950 transition"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </Badge>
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
            if (draft.trim()) addIngredients(draft);
          }}
          placeholder={
            ingredients.length === 0
              ? "Type ingredients (e.g. spinach, chickpeas, tomatoes) and press Enter..."
              : ingredients.length >= MAX_INGREDIENTS
                ? "Max 15 ingredients reached"
                : "Add another ingredient..."
          }
          className="min-w-[200px] flex-1 bg-transparent py-1 text-sm text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
          aria-label="Add fridge ingredients"
        />

        <span className="ml-auto text-xs font-mono text-muted-foreground">
          {ingredients.length}/{MAX_INGREDIENTS}
        </span>
      </div>

      {unusedSuggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="mr-1 font-medium">Quick add:</span>
          {unusedSuggestions.map((item) => (
            <button
              key={item}
              type="button"
              disabled={disabled || ingredients.length >= MAX_INGREDIENTS}
              onClick={() => addIngredients(item)}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-white px-2.5 py-0.5 text-xs text-foreground/80 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900 disabled:opacity-50"
            >
              <Plus className="h-3 w-3" />
              {item}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
