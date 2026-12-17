"use client";

import { useTimezoneDisplay } from "@/lib/hooks/use-timezone-display";
import { zoneLabel } from "@/lib/timezone-names";
import { type Option, None, Some } from "@/types/option";

/** "Lisbon time" while the device override is active. */
export function useOverrideZoneLabel(): Option<string> {
  const { overrideActive, displayZone } = useTimezoneDisplay();
  return overrideActive ? Some(zoneLabel(displayZone)) : None;
}
