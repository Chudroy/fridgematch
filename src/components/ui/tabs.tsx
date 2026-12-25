"use client";

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";
import {
  segmentedItemVariants,
  segmentedTrackVariants,
} from "@/components/ui/segmented-control";

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn(
        "group/tabs flex gap-2 data-horizontal:flex-col",
        className
      )}
      {...props}
    />
  );
}

function TabsList({
  className,
  size = "md",
  fullWidth = false,
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof segmentedTrackVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(segmentedTrackVariants({ size, fullWidth }), className)}
      {...props}
    />
  );
}

function TabsTrigger({
  className,
  size = "md",
  ...props
}: TabsPrimitive.Tab.Props & { size?: "sm" | "md" }) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        segmentedItemVariants({ size, active: false }),
        "flex-1 gap-1.5 data-active:bg-foreground data-active:font-medium data-active:text-card [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("flex-1 text-sm outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
