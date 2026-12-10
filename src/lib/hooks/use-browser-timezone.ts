import { useMemo, useSyncExternalStore } from "react";
import { usableBrowserZone } from "@/lib/timezone-display";
import { getBrowserTimezone } from "@/lib/timezone-utils";
import type { Option } from "@/types/option";

const RECHECK_MS = 60_000;

// Browsers fire no event when the OS zone changes, so re-read at these moments.
function subscribe(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  window.addEventListener("focus", onChange);
  window.addEventListener("pageshow", onChange);
  const interval = window.setInterval(onChange, RECHECK_MS);
  return () => {
    document.removeEventListener("visibilitychange", onChange);
    window.removeEventListener("focus", onChange);
    window.removeEventListener("pageshow", onChange);
    window.clearInterval(interval);
  };
}

const serverSnapshot = () => "";

/** The zone the browser is in now, or None when it cannot be trusted. */
export function useBrowserTimezone(): Option<string> {
  const raw = useSyncExternalStore(subscribe, getBrowserTimezone, serverSnapshot);
  return useMemo(() => usableBrowserZone(raw), [raw]);
}
