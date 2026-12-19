import { useMemo, useState } from "react";
import type { DateTime } from "ts-luxon";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { KEEP_WHILE_LOADING } from "@/lib/api/swr-options";
import {
  useEnrichedCoachingSessionsForUser,
  CoachingSessionInclude,
} from "@/lib/api/coaching-sessions";
import { useCurrentOrganization } from "@/lib/hooks/use-current-organization";
import type { Week } from "@/lib/week-grid/week";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { type Option, None, Some } from "@/types/option";

export interface WeekSessions {
  sessions: EnrichedCoachingSession[];
  isLoading: boolean;
  /** Loading the same week, organization and user in another zone, with the last zone's sessions kept up. */
  refetching: boolean;
  isError: boolean;
  refresh: () => void;
}

const WEEK_INCLUDES = [
  CoachingSessionInclude.Relationship,
  CoachingSessionInclude.Series,
  CoachingSessionInclude.Topics,
  CoachingSessionInclude.Goal,
];

/**
 * The viewer's sessions for one week, Monday through Sunday in the week's zone; `enabled: false` skips the fetch.
 * A zone switch keeps the same week's sessions up while it refetches; a different week waits empty.
 */
export function useWeekSessions(week: Week, enabled = true): WeekSessions {
  const userId = useAuthStore((s) => s.userId);
  const { currentOrganizationId } = useCurrentOrganization();
  // Everything in the query key but the zone: only a zone switch may keep the last answer up.
  const scope = `${week.days[0].toISODate()}|${currentOrganizationId}|${userId}`;
  const [loadedScope, setLoadedScope] = useState(scope);
  const sameScope = loadedScope === scope;

  // Fetching before the organization is known would briefly show every organization's sessions.
  const fetchFor = currentOrganizationId && enabled ? userId : null;
  const { enrichedSessions, isLoading, isError, refresh } = useEnrichedCoachingSessionsForUser(
    fetchFor,
    week.days[0],
    week.days[6],
    WEEK_INCLUDES,
    "date",
    "asc",
    undefined,
    week.start.zoneName,
    currentOrganizationId ?? undefined,
    sameScope ? KEEP_WHILE_LOADING : undefined
  );
  // Only a fetch that ran and succeeded counts as loaded; a skipped one kept nothing.
  const loaded = Boolean(fetchFor) && !isLoading && !isError;
  const [loadedFor, setLoadedFor] = useState<Option<string>>(loaded ? Some(scope) : None);
  const scopeLoaded = loadedFor.some && loadedFor.val === scope;
  if (loaded && !scopeLoaded) {
    setLoadedFor(Some(scope));
    setLoadedScope(scope);
  }

  return { sessions: enrichedSessions, isLoading, refetching: isLoading && scopeLoaded, isError, refresh };
}

function shiftWeek(week: Week, weeks: number): Week {
  return { start: week.start.plus({ weeks }), days: week.days.map((day) => day.plus({ weeks })) };
}

export interface AdjacentWeeks {
  sessions: EnrichedCoachingSession[];
  /** The span whose sessions are loaded: the shown week, plus each neighbour that loaded. */
  known: { from: DateTime; to: DateTime };
}

/** Loads the weeks either side of `week`, so paging doesn't wait and a move can be checked across the edge. */
export function useAdjacentWeekSessions(week: Week): AdjacentWeeks {
  const before = useWeekSessions(shiftWeek(week, -1));
  const after = useWeekSessions(shiftWeek(week, 1));
  const beforeLoaded = !before.isLoading && !before.isError;
  const afterLoaded = !after.isLoading && !after.isError;
  return useMemo(() => {
    const weekEnd = week.start.plus({ weeks: 1 });
    return {
      sessions: [...(beforeLoaded ? before.sessions : []), ...(afterLoaded ? after.sessions : [])],
      known: {
        from: beforeLoaded ? week.start.minus({ weeks: 1 }) : week.start,
        to: afterLoaded ? weekEnd.plus({ weeks: 1 }) : weekEnd,
      },
    };
  }, [week.start, before.sessions, after.sessions, beforeLoaded, afterLoaded]);
}
