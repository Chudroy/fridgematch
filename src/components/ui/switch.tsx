"use client"

import * as React from "react"
import { cn } from "cn"

interface SwitchPillProps
  extends Omit<
    React.ComponentProps<"button">,
    "type" | "role" | "aria-checked" | "onClick"
  > {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}

function SwitchPill({
  checked,
  onCheckedChange,
  className,
  children,
  ...props
}: SwitchPillProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-slot="switch-pill"
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-45 sm:min-h-0",
        className
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors",
          checked ? "bg-foreground" : "bg-foreground/20"
        )}
      >
        <span
          className={cn(
            "inline-block h-3 w-3 rounded-full bg-card transition-transform",
            checked ? "translate-x-3.5" : "translate-x-0.5"
          )}
        />
      </span>
      <span className="whitespace-nowrap">{children}</span>
    </button>
  )
}

export { SwitchPill, type SwitchPillProps }
