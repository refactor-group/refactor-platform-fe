"use client";

import { useState } from "react";
import { ChevronDown, Globe } from "lucide-react";

import { cn } from "@/components/lib/utils";
import { TimezoneMenu } from "@/components/ui/timezone/timezone-menu";
import { MODAL_DESKTOP_QUERY } from "@/lib/breakpoints";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { useNow } from "@/lib/hooks/use-now";
import { useTimezoneDisplay } from "@/lib/hooks/use-timezone-display";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import {
  TimezoneChipSize,
  TimezoneChoice,
  chipAccessibleName,
  chipLabel,
  timezoneMenuModel,
} from "@/lib/timezone-menu";
import { unwrapOr } from "@/types/option";

interface TimezoneChipProps {
  size: TimezoneChipSize;
  className?: string;
}

const CLOCK_MS = 60_000;

const SIZE_CLASSES: Record<TimezoneChipSize, { chip: string; globe: string; chevron: string }> = {
  [TimezoneChipSize.Week]: {
    chip: "h-[26px] gap-1.5 px-2.5",
    globe: "h-3.5 w-3.5",
    chevron: "h-3 w-3",
  },
  [TimezoneChipSize.Inline]: {
    chip: "h-6 gap-1 px-2",
    globe: "h-3 w-3",
    chevron: "h-[11px] w-[11px]",
  },
};

// The pseudo-element gives phones a 44px target around the drawn chip.
const CHIP =
  "relative inline-flex shrink-0 items-center whitespace-nowrap rounded-full text-xs font-medium transition-colors duration-150 before:absolute before:inset-x-0 before:top-1/2 before:h-11 before:-translate-y-1/2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none modal:before:hidden";

export function TimezoneChip({ size, className }: TimezoneChipProps) {
  const display = useTimezoneDisplay();
  const userId = useAuthStore((state) => state.userId);
  const now = useNow(CLOCK_MS);
  const desktop = unwrapOr(useMediaQuery(MODAL_DESKTOP_QUERY), false);
  const [open, setOpen] = useState(false);
  const shown = size === TimezoneChipSize.Inline || display.differ;
  // A hidden chip forgets its menu, so it comes back closed.
  if (!shown && open) setOpen(false);

  if (!shown) return null;

  const { displayZone, overrideActive, showBrowserZone, showProfileZone } = display;
  const sizes = SIZE_CLASSES[size];
  const active = open || overrideActive;
  const choose = (choice: TimezoneChoice) =>
    choice === TimezoneChoice.Browser ? showBrowserZone() : showProfileZone();

  return (
    <TimezoneMenu
      model={timezoneMenuModel(display, now, userId)}
      open={open && shown}
      onOpenChange={setOpen}
      onChoose={choose}
      desktop={desktop}
      trigger={
        <button
          type="button"
          aria-label={chipAccessibleName(displayZone)}
          className={cn(
            CHIP,
            sizes.chip,
            active ? "bg-brand-tint text-brand-strong" : "bg-fill text-foreground hover:bg-fill-hover",
            className
          )}
        >
          <Globe aria-hidden className={sizes.globe} />
          {chipLabel(displayZone, size)}
          <ChevronDown aria-hidden className={sizes.chevron} />
        </button>
      }
    />
  );
}
