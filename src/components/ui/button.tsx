import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border border-transparent bg-clip-padding font-medium whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-foreground text-card transition-opacity hover:opacity-85",
        surface:
          "border-border bg-card text-foreground hover:border-foreground/50 hover:bg-background",
        outline:
          "border-border bg-transparent text-muted-foreground hover:border-foreground/50 hover:text-foreground",
        ghost:
          "text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        destructive:
          "bg-terracotta-soft text-terracotta hover:bg-terracotta-soft/80",
        link: "text-foreground underline-offset-4 hover:underline",
        text: "text-muted-foreground hover:text-foreground",
      },
      size: {
        default:
          "min-h-11 gap-2 px-5 py-2.5 text-sm sm:min-h-0 sm:py-2 sm:text-[13px]",
        lg: "min-h-11 gap-2 px-5 py-2.5 text-[13.5px]",
        sm: "min-h-11 gap-1.5 px-4 py-2 text-[13px] sm:min-h-0 sm:py-1.5 sm:text-xs",
        pill: "min-h-9 gap-1.5 px-2.5 py-1 text-[11.5px] sm:min-h-0 sm:px-3 sm:py-1.5 sm:text-xs",
        xs: "min-h-9 gap-1 px-3 py-1 text-[11px] sm:min-h-0",
        text: "min-h-9 gap-1.5 rounded-md px-1.5 py-1 text-xs font-normal sm:min-h-0",
        inline: "inline-block rounded-sm px-0 py-0 text-xs underline",
        icon: "h-8 w-8 md:h-7 md:w-7",
        "icon-lg": "h-11 w-11 sm:h-8 sm:w-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
