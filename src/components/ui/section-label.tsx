import type * as React from "react";
import { cn } from "cn";

function SectionLabel({
  as = "p",
  className,
  ...props
}: React.ComponentProps<"p"> & { as?: "p" | "span" }) {
  const Comp = as;
  return (
    <Comp
      data-slot="section-label"
      className={cn(
        "font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

export { SectionLabel };
