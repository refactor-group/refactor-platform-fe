import { useEffect, useState } from "react";
import { DateTime } from "ts-luxon";
import { useInterval } from "@/lib/hooks/use-interval";

export interface NowReading {
  now: DateTime;
  previous: DateTime;
}

// Read the clock at the call, not in the updater, which React may run later.
const reader = () => {
  const now = DateTime.now();
  return (last: NowReading): NowReading => ({ now, previous: last.now });
};

/** The current time and the reading before it, refreshed every `intervalMs` and when the tab becomes visible. */
export function useNowReading(intervalMs: number): NowReading {
  const [reading, setReading] = useState(() => {
    const now = DateTime.now();
    return { now, previous: now };
  });
  useInterval(() => setReading(reader()), intervalMs);
  // Background tabs throttle or pause intervals.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") setReading(reader());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  return reading;
}

/** The current time, refreshed every `intervalMs` and when the tab becomes visible. */
export function useNow(intervalMs: number): DateTime {
  return useNowReading(intervalMs).now;
}
