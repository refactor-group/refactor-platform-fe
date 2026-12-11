"use client";

import { Globe } from "lucide-react";
import { useTimezoneDisplay } from "@/lib/hooks/use-timezone-display";
import { zoneLabel } from "@/lib/timezone-names";
import { type Option, None, Some } from "@/types/option";

/** "Lisbon time" while the device override is active. */
export function useOverrideZoneLabel(): Option<string> {
  const { overrideActive, displayZone } = useTimezoneDisplay();
  return overrideActive ? Some(zoneLabel(displayZone)) : None;
}

export function TimezoneLabel({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-normal text-muted-foreground">
      <Globe aria-hidden className="h-3 w-3 shrink-0" />
      {text}
    </span>
  );
}

/** The label joined to the end of the line it sits on by a middle dot. */
export function JoinedTimezoneLabel({ text }: { text: string }) {
  // A space, not a margin, so a wrapped label starts flush.
  return (
    <>
      {" "}
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span aria-hidden className="text-faint">
          ·
        </span>
        <TimezoneLabel text={text} />
      </span>
    </>
  );
}
