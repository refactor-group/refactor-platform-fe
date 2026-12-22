"use client";

import { useCallback } from "react";
import { DateTime } from "ts-luxon";
import { useNearestCoachingSessions } from "@/lib/api/coaching-sessions";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import type { CoachingSession } from "@/types/coaching-session";
import { Some } from "@/types/option";

export interface SessionHeaderNearest {
  /** True until the read answers, so Schedule next never flashes in. */
  laterSessionBooked: boolean;
  refresh: () => void;
}

/** Whether a later session is booked in this session's relationship, from one `/nearest` read. */
export function useSessionHeaderNearest(session: CoachingSession): SessionHeaderNearest {
  const userId = useAuthStore((s) => s.userId);
  const { sessions, isLoading, isError, refresh } = useNearestCoachingSessions(
    Some({
      userId,
      relationshipIds: [session.coaching_relationship_id],
      around: session.date,
      before: 0,
      after: 2,
      fetchedFor: session.date,
    })
  );
  const refreshRead = useCallback(() => void refresh(), [refresh]);
  const startOf = (s: CoachingSession) => DateTime.fromISO(s.date, { zone: "utc" });
  const startsLater = (s: CoachingSession) => s.id !== session.id && startOf(s) > startOf(session);
  const answered = !isLoading && !isError;
  return {
    laterSessionBooked: !answered || sessions.some(startsLater),
    refresh: refreshRead,
  };
}
