import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium",
  {
    variants: {
      variant: {
        matcha: "bg-matcha-soft text-matcha",
        ochre: "bg-ochre-soft text-ochre",
        "ochre-outline":
          "border border-ochre/35 bg-ochre-soft font-mono text-[11px] font-semibold text-ochre",
        terracotta: "bg-terracotta-soft text-terracotta",
        solid: "bg-foreground text-card",
        neutral: "border border-border bg-card font-normal text-foreground",
        muted: "bg-background font-normal text-muted-foreground",
        dashed:
          "border border-dashed border-foreground/20 font-normal text-muted-foreground",
        herb:
          "border border-dotted border-ochre/35 bg-ochre-soft/45 font-normal text-muted-foreground",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
)

function Badge({
  className,
  variant = "neutral",
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
