import type * as React from "react";
import { cn } from "cn";

interface StepItem {
  readonly num: string;
  readonly title: string;
  readonly detail: string;
}

function StepList({
  steps,
  className,
  ...props
}: Omit<React.ComponentProps<"ol">, "children"> & {
  steps: readonly StepItem[];
}) {
  return (
    <ol
      data-slot="step-list"
      className={cn(
        "min-w-0 space-y-1.5 text-[11.5px] leading-snug sm:space-y-2 sm:text-xs",
        className
      )}
      {...props}
    >
      {steps.map((step) => (
        <li key={step.num} className="flex min-w-0 items-baseline gap-2.5">
          <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
            {step.num}
          </span>
          <p className="min-w-0 text-muted-foreground">
            <strong className="font-medium text-foreground">
              {step.title}
            </strong>{" "}
            — {step.detail}
          </p>
        </li>
      ))}
    </ol>
  );
}

export { StepList };
