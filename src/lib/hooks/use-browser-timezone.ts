import { useMemo, useSyncExternalStore } from "react";
import { usableBrowserZone } from "@/lib/timezone-display";
import { getBrowserTimezone } from "@/lib/timezone-utils";
import type { Option } from "@/types/option";

// Browsers fire no event when the OS zone changes. Focus and pageshow re-read it here; the provider's
// clock re-renders on the minute and on visibility, and each render re-reads it too.
function subscribe(onChange: () => void): () => void {
  window.addEventListener("focus", onChange);
  window.addEventListener("pageshow", onChange);
  return () => {
    window.removeEventListener("focus", onChange);
    window.removeEventListener("pageshow", onChange);
  };
}

const serverSnapshot = () => "";

/** The zone the browser is in now, or None when it cannot be trusted. */
export function useBrowserTimezone(): Option<string> {
  const raw = useSyncExternalStore(subscribe, getBrowserTimezone, serverSnapshot);
  return useMemo(() => usableBrowserZone(raw), [raw]);
}
