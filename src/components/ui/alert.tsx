import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const alertVariants = cva("border", {
  variants: {
    variant: {
      error: "border-terracotta/25 bg-terracotta-soft text-terracotta",
      neutral: "border-border bg-background text-muted-foreground",
    },
    size: {
      sm: "rounded-xl px-3.5 py-2.5 text-xs",
      md: "rounded-2xl px-5 py-4 text-sm",
    },
  },
  defaultVariants: {
    variant: "error",
    size: "sm",
  },
})

interface AlertProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof alertVariants> {
  action?: React.ReactNode
}

function Alert({
  className,
  variant = "error",
  size = "sm",
  action,
  children,
  ...props
}: AlertProps) {
  return (
    <div
      data-slot="alert"
      role={variant === "error" ? "alert" : undefined}
      className={cn(
        alertVariants({ variant, size }),
        action &&
          "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
      {...props}
    >
      {action ? <p>{children}</p> : children}
      {action}
    </div>
  )
}

export { Alert, alertVariants, type AlertProps }
