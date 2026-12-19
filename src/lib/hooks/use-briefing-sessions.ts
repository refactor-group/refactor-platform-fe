import { useCallback, useMemo } from "react";
import type { DateTime } from "ts-luxon";
import { lookaheadEnd } from "@/lib/briefing-window";
import { useNow } from "@/lib/hooks/use-now";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useWeekAt } from "@/lib/hooks/use-week-at";
import { useWeekSessions } from "@/lib/hooks/use-week-sessions";
import { sessionStartIn } from "@/lib/session-window";
import { CURRENT_WEEK, waiting } from "@/lib/week-grid/week";
import type { EnrichedCoachingSession } from "@/types/coaching-session";

export interface BriefingSessions {
  /** This week's sessions, plus next week's that start by `lookaheadEnd`. */
  sessions: EnrichedCoachingSession[];
  isLoading: boolean;
  isError: boolean;
  refresh: () => void;
  /** Ticks every 30s, in the user's zone. */
  now: DateTime;
}

/** The viewer's sessions from this week through the briefing's look-ahead. */
export function useBriefingSessions(): BriefingSessions {
  const timezone = useUserTimezone();
  const now = useNow(30_000);
  const week = useWeekAt(CURRENT_WEEK, now, timezone);
  const nextWeek = useWeekAt(CURRENT_WEEK + 1, now, timezone);
  const current = useWeekSessions(week);
  const following = useWeekSessions(nextWeek);

  const { refresh: refreshCurrent } = current;
  const { refresh: refreshFollowing } = following;
  const refresh = useCallback(() => {
    refreshCurrent();
    refreshFollowing();
  }, [refreshCurrent, refreshFollowing]);

  const end = lookaheadEnd(now, timezone);
  // Only on Sunday may next week's loading or error hold the briefing.
  const reachesNextWeek = end >= nextWeek.start;
  const endMillis = end.toMillis();

  const sessions = useMemo(
    () => [
      ...current.sessions,
      ...following.sessions.filter((s) => sessionStartIn(s.date, timezone).toMillis() <= endMillis),
    ],
    [current.sessions, following.sessions, endMillis, timezone]
  );
  const zonedNow = useMemo(() => now.setZone(timezone), [now, timezone]);

  return {
    sessions,
    isLoading: waiting(current) || (reachesNextWeek && waiting(following)),
    isError: current.isError || (reachesNextWeek && following.isError),
    refresh,
    now: zonedNow,
  };
}
