import type * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { cva } from "class-variance-authority";
import { cn } from "cn";

const inputFieldVariants = cva(
  "w-full rounded-xl border border-transparent bg-background text-base text-foreground transition-colors outline-none placeholder:text-muted-foreground/80 sm:text-sm",
  {
    variants: {
      focusMode: {
        self: "focus:border-foreground/50 focus:bg-white",
        within: "focus-within:border-foreground/50 focus-within:bg-white",
      },
    },
    defaultVariants: {
      focusMode: "self",
    },
  }
);

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        inputFieldVariants({ focusMode: "self" }),
        "h-11 min-w-0 px-3.5 py-1 file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20",
        className
      )}
      {...props}
    />
  );
}

export { Input, inputFieldVariants };
