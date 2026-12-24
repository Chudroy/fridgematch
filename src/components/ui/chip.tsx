import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const chipVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40",
  {
    variants: {
      tone: {
        matcha: "",
        solid: "",
        surface:
          "border-border bg-card text-foreground hover:border-foreground/40",
        preset:
          "border-border bg-card/70 text-foreground/85 hover:border-foreground/40 hover:bg-card disabled:opacity-50",
      },
      size: {
        default:
          "min-h-10 px-3 py-1.5 text-[13px] sm:min-h-0 sm:px-2.5 sm:py-1 sm:text-xs",
        compact:
          "min-h-9 px-3 py-1 text-[13px] sm:min-h-0 sm:px-2.5 sm:py-0.5 sm:text-xs",
        preset:
          "min-h-11 px-4 py-2 text-[13px] sm:min-h-0 sm:px-3 sm:py-1 sm:text-xs",
      },
      selected: {
        true: "",
        false: "",
      },
    },
    compoundVariants: [
      {
        tone: "matcha",
        selected: true,
        className: "border-transparent bg-matcha-soft font-medium text-matcha",
      },
      {
        tone: "matcha",
        selected: false,
        className:
          "border-border bg-transparent text-muted-foreground hover:border-foreground/50 hover:text-foreground",
      },
      {
        tone: "solid",
        selected: true,
        className: "border-foreground bg-foreground font-medium text-card",
      },
      {
        tone: "solid",
        selected: false,
        className:
          "border-border bg-transparent text-muted-foreground hover:border-foreground/50 hover:text-foreground",
      },
    ],
    defaultVariants: {
      tone: "surface",
      size: "default",
      selected: false,
    },
  }
)

interface ChipProps
  extends Omit<React.ComponentProps<"button">, "type">,
    VariantProps<typeof chipVariants> {
  selected?: boolean
}

function Chip({
  className,
  tone = "surface",
  size = "default",
  selected,
  ...props
}: ChipProps) {
  const isToggle = tone === "matcha" || tone === "solid"
  return (
    <button
      type="button"
      data-slot="chip"
      aria-pressed={isToggle ? Boolean(selected) : undefined}
      className={cn(
        chipVariants({ tone, size, selected: Boolean(selected) }),
        className
      )}
      {...props}
    />
  )
}

export { Chip, chipVariants, type ChipProps }
