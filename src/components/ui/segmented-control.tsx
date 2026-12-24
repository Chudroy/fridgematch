"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const segmentedTrackVariants = cva(
  "inline-flex items-center rounded-full border border-border bg-card",
  {
    variants: {
      size: {
        sm: "h-8 p-0.5 font-mono text-[11px] md:h-7",
        md: "h-11 p-1 text-xs",
      },
      fullWidth: {
        true: "grid w-full auto-cols-fr grid-flow-col",
        false: "w-fit shrink-0",
      },
    },
    defaultVariants: {
      size: "md",
      fullWidth: false,
    },
  }
)

const segmentedItemVariants = cva(
  "inline-flex h-full cursor-pointer items-center justify-center rounded-full whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      size: {
        sm: "min-w-[26px] px-1.5 uppercase sm:min-w-[30px] sm:px-2",
        md: "px-3 text-xs",
      },
      active: {
        true: "bg-foreground font-medium text-card",
        false: "font-normal text-muted-foreground hover:text-foreground",
      },
    },
    defaultVariants: {
      size: "md",
      active: false,
    },
  }
)

interface SegmentedOption<T extends string = string> {
  value: T
  label: React.ReactNode
}

interface SegmentedControlProps<T extends string = string>
  extends VariantProps<typeof segmentedTrackVariants> {
  ariaLabel: string
  value: T
  options: readonly SegmentedOption<T>[]
  onValueChange: (value: T) => void
  className?: string
  itemClassName?: string
}

function SegmentedControl<T extends string = string>({
  ariaLabel,
  value,
  options,
  onValueChange,
  size = "md",
  fullWidth = false,
  className,
  itemClassName,
}: SegmentedControlProps<T>) {
  return (
    <fieldset
      data-slot="segmented-control"
      aria-label={ariaLabel}
      className={cn(
        "m-0",
        segmentedTrackVariants({ size, fullWidth }),
        className
      )}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            data-slot="segmented-control-item"
            data-active={active ? "" : undefined}
            aria-pressed={active}
            onClick={() => onValueChange(option.value)}
            className={cn(
              segmentedItemVariants({ size, active }),
              itemClassName
            )}
          >
            {option.label}
          </button>
        )
      })}
    </fieldset>
  )
}

export {
  SegmentedControl,
  segmentedTrackVariants,
  segmentedItemVariants,
  type SegmentedOption,
  type SegmentedControlProps,
}
