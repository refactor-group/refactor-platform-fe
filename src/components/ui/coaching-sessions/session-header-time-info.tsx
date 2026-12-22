"use client";

import { type ReactNode, useState } from "react";
import { Info } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { InfoButton, InfoButtonSize } from "@/components/ui/info-button";
import { SheetTitle } from "@/components/ui/sheet";
import { TimezoneChip } from "@/components/ui/timezone/timezone-chip";
import { MODAL_DESKTOP_QUERY } from "@/lib/breakpoints";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { TimezoneChipSize } from "@/lib/timezone-menu";
import { Some, unwrapOr } from "@/types/option";

const TITLE = "Session time";

// InfoButton's Label-size trigger, for the phone sheet.
const SHEET_TRIGGER =
  "-my-2 -ml-1 flex h-8 w-8 items-center justify-center rounded-full text-ink-2 transition-colors duration-150 hover:bg-fill hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** The (i) beside the header's time: the zone note, and the zone chip while the viewer is away. */
export function SessionHeaderTimeInfo({ info, zoneNote }: { info: string; zoneNote: string }) {
  const desktop = unwrapOr(useMediaQuery(MODAL_DESKTOP_QUERY), false);
  const zone = (
    <>
      <p className="text-muted-foreground">{zoneNote}</p>
      <TimezoneChip size={TimezoneChipSize.Inline} className="mt-2" />
    </>
  );

  if (!desktop) return <TimeInfoSheet info={info}>{zone}</TimeInfoSheet>;

  return (
    <InfoButton
      title={TITLE}
      info={info}
      size={InfoButtonSize.Label}
      contentClassName="w-72"
      className="-ml-1"
    >
      {zone}
    </InfoButton>
  );
}

function TimeInfoSheet({ info, children }: { info: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = (
    <button type="button" aria-label={`About ${TITLE}`} className={SHEET_TRIGGER}>
      <Info className="h-4 w-4" aria-hidden />
    </button>
  );
  return (
    <BottomSheet open={open} onClose={() => setOpen(false)} trigger={Some({ element: trigger, onOpen: () => setOpen(true) })}>
      <SheetTitle className="shrink-0 px-5 pb-1 pt-3 text-base">{TITLE}</SheetTitle>
      <div className="overflow-y-auto px-5 pb-6 pt-1 text-sm">
        <p className="text-muted-foreground">{info}</p>
        <div className="mt-3">{children}</div>
      </div>
    </BottomSheet>
  );
}
