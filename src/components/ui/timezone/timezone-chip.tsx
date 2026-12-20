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
import { None, unwrapOr } from "@/types/option";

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

// Below modal the transparent button gives phones a 44px target without reaching over its neighbors.
const BUTTON = "group inline-flex min-h-11 shrink-0 items-center focus-visible:outline-none modal:min-h-0";
const FACE =
  "inline-flex items-center whitespace-nowrap rounded-full text-xs font-medium transition-colors duration-150 group-focus-visible:ring-2 group-focus-visible:ring-ring motion-reduce:transition-none";

export function TimezoneChip({ size, className }: TimezoneChipProps) {
  const display = useTimezoneDisplay();
  const userId = useAuthStore((state) => state.userId);
  const now = useNow(CLOCK_MS);
  const desktop = unwrapOr(useMediaQuery(MODAL_DESKTOP_QUERY), false);
  const [open, setOpen] = useState(false);
  const away = display.differ ? display.browserZone : None;
  // A hidden chip forgets its menu, so it comes back closed.
  if (away.none && open) setOpen(false);

  if (away.none) return null;

  const { displayZone, overrideActive, showBrowserZone, showProfileZone } = display;
  const sizes = SIZE_CLASSES[size];
  const active = open || overrideActive;
  const choose = (choice: TimezoneChoice) =>
    choice === TimezoneChoice.Browser ? showBrowserZone() : showProfileZone();

  return (
    <TimezoneMenu
      model={timezoneMenuModel(display, away.val, now, userId)}
      open={open}
      onOpenChange={setOpen}
      onChoose={choose}
      desktop={desktop}
      trigger={
        <button type="button" aria-label={chipAccessibleName(displayZone)} className={cn(BUTTON, className)}>
          <span
            data-chip-face
            className={cn(
              FACE,
              sizes.chip,
              active ? "bg-brand-tint text-brand-strong" : "bg-fill text-foreground group-hover:bg-fill-hover"
            )}
          >
            <Globe aria-hidden className={sizes.globe} />
            {chipLabel(displayZone, size)}
            <ChevronDown aria-hidden className={sizes.chevron} />
          </span>
        </button>
      }
    />
  );
}
