import type { DateTime } from "ts-luxon";
import { useBriefingSessions } from "@/lib/hooks/use-briefing-sessions";
import { selectNextUpcomingSession } from "@/lib/utils/session";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { type Option, None, Some } from "@/types/option";

export interface NextSession {
  session: Option<EnrichedCoachingSession>;
  isLoading: boolean;
  isError: boolean;
  refresh: () => void;
  /** Ticks every 30s, in the user's zone. */
  now: DateTime;
}

/** The viewer's next non-past session through Sunday of the current week, plus tomorrow. */
export function useNextSession(): NextSession {
  const { sessions, isLoading, isError, refresh, now } = useBriefingSessions();
  const next = selectNextUpcomingSession(sessions, now);
  return { session: next ? Some(next) : None, isLoading, isError, refresh, now };
}
