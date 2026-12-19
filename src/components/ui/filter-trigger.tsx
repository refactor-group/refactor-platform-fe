"use client";

import { forwardRef, type ButtonHTMLAttributes } from "react";
import { ChevronDown, ListFilter } from "lucide-react";

import { cn } from "@/components/lib/utils";
import { Button } from "@/components/ui/button";

/** Default is 36px with the label from lg up; Phone is a 44px icon. */
export enum FilterTriggerSize {
  Default = "default",
  Phone = "phone",
}

const TRIGGER_CLASSES: Record<FilterTriggerSize, string> = {
  [FilterTriggerSize.Default]: "relative w-9 max-w-[240px] px-0 text-[13px] lg:w-auto lg:px-3.5",
  [FilterTriggerSize.Phone]: "relative h-11 w-11 px-0 text-[13px]",
};

export interface FilterTriggerProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  label: string;
  active: boolean;
  size: FilterTriggerSize;
}

/** Below lg an icon, with a dot when a filter is set; the label stays for screen readers. */
export const FilterTrigger = forwardRef<HTMLButtonElement, FilterTriggerProps>(
  function FilterTrigger({ label, active, size, className, ...props }, ref) {
    const phone = size === FilterTriggerSize.Phone;
    return (
      <Button
        ref={ref}
        variant="secondary"
        size="sm"
        className={cn(TRIGGER_CLASSES[size], className)}
        {...props}
      >
        <ListFilter aria-hidden />
        <span className={cn("sr-only truncate", !phone && "lg:not-sr-only")}>{label}</span>
        {!phone && <ChevronDown aria-hidden className="hidden text-faint lg:block" />}
        {active && (
          <span
            aria-hidden
            className={cn("absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-brand", !phone && "lg:hidden")}
          />
        )}
      </Button>
    );
  }
);
