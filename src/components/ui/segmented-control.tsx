"use client";

import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";

import { cn } from "@/components/lib/utils";

export enum SegmentSize {
  Xs = "xs",
  Sm = "sm",
  Lg = "lg",
}

const SEGMENT_SIZE_CLASSES: Record<SegmentSize, string> = {
  [SegmentSize.Xs]: "h-[22px] px-2 py-0 text-pill",
  [SegmentSize.Sm]: "h-8 px-3.5 text-[13px]",
  [SegmentSize.Lg]: "h-11 px-4 text-[13px]",
};

export const segmentedTrackClasses = "inline-flex rounded-full bg-fill p-0.5";

/** A segment's look, shared with the avatar menu's Appearance row. */
export function segmentClasses(size: SegmentSize): string {
  return cn(
    "rounded-full font-medium text-muted-foreground",
    "data-[state=checked]:bg-background data-[state=checked]:text-foreground data-[state=checked]:shadow-sm",
    SEGMENT_SIZE_CLASSES[size]
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  size: SegmentSize.Sm | SegmentSize.Lg;
  fullWidth: boolean;
  className: string;
}

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onValueChange,
  size,
  fullWidth,
  className,
}: SegmentedControlProps<T>) {
  return (
    <RadioGroupPrimitive.Root
      aria-label={label}
      orientation="horizontal"
      loop
      value={value}
      // Radix types the value as string; only our options' values reach it.
      onValueChange={(next) => onValueChange(next as T)}
      className={cn(segmentedTrackClasses, fullWidth && "w-full", className)}
    >
      {options.map((option) => (
        <RadioGroupPrimitive.Item
          key={option.value}
          value={option.value}
          className={cn(
            segmentClasses(size),
            "transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
            fullWidth && "flex-1"
          )}
        >
          {option.label}
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  );
}
