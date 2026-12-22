"use client";

import { useCallback } from "react";
import { DateTime } from "ts-luxon";
import { useNearestCoachingSessions } from "@/lib/api/coaching-sessions";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { CoachingSessionInclude, type CoachingSession, type EnrichedCoachingSession } from "@/types/coaching-session";
import { None, Some, type Option } from "@/types/option";

export interface SessionHeaderNearest {
  /** This session as the list reads return it, with its relationship. */
  enriched: Option<EnrichedCoachingSession>;
  /** True until the read answers, so Schedule next never flashes in. */
  laterSessionBooked: boolean;
  refresh: () => void;
}

/** This session and the next one booked in its relationship, from one `/nearest` read. */
export function useSessionHeaderNearest(session: CoachingSession): SessionHeaderNearest {
  const userId = useAuthStore((s) => s.userId);
  const { sessions, isLoading, isError, refresh } = useNearestCoachingSessions(
    Some({
      userId,
      relationshipIds: [session.coaching_relationship_id],
      around: session.date,
      before: 0,
      after: 2,
      include: [CoachingSessionInclude.Relationship],
      fetchedFor: session.date,
    })
  );
  const refreshRead = useCallback(() => void refresh(), [refresh]);
  const found = sessions.find((s) => s.id === session.id);
  const startOf = (s: CoachingSession) => DateTime.fromISO(s.date, { zone: "utc" });
  const startsLater = (s: CoachingSession) => s.id !== session.id && startOf(s) > startOf(session);
  const answered = !isLoading && !isError;
  return {
    enriched: found ? Some(found) : None,
    laterSessionBooked: !answered || sessions.some(startsLater),
    refresh: refreshRead,
  };
}
