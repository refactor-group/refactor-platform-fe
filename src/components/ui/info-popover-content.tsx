"use client";

import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/components/lib/utils";
import { PopoverContent } from "@/components/ui/popover";

interface InfoPopoverContentProps extends ComponentPropsWithoutRef<typeof PopoverContent> {
  title: string;
  info: string;
}

/** What an (i) opens: a title, its explanation, then any children. */
export function InfoPopoverContent({ title, info, className, children, ...props }: InfoPopoverContentProps) {
  return (
    <PopoverContent className={cn("w-64 p-3 text-sm", className)} {...props}>
      <p className="font-medium text-foreground">{title}</p>
      <p className="mt-1 text-muted-foreground">{info}</p>
      {/* empty:hidden: a child that renders nothing leaves no gap. */}
      {children && <div className="mt-3 empty:hidden">{children}</div>}
    </PopoverContent>
  );
}
