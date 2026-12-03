import { useEffect, useState } from "react";
import { DateTime } from "ts-luxon";
import { useInterval } from "@/lib/hooks/use-interval";

/** The current time, refreshed every `intervalMs` and when the tab becomes visible. */
export function useNow(intervalMs: number): DateTime {
  const [now, setNow] = useState(() => DateTime.now());
  useInterval(() => setNow(DateTime.now()), intervalMs);
  // Background tabs throttle or pause intervals.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") setNow(DateTime.now());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  return now;
}
