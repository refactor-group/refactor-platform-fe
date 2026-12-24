"use client";

import { useMemo } from "react";
import type { DateTime } from "ts-luxon";
import { CoachingSessionInclude, useEnrichedCoachingSessionsForUser } from "@/lib/api/coaching-sessions";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { type Availability, availabilityOf, busySessions, busyWindow } from "@/lib/schedule-draft";
import type { BusySession } from "@/lib/scheduling";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import type { Option } from "@/types/option";

export interface MonthSessions {
  /** Kept whole so an overlapped one can be moved. */
  sessions: EnrichedCoachingSession[];
  busy: BusySession[];
  /** Whether `busy` has been read; empty while loading or failed isn't free. */
  availability: Availability;
}

/** The viewer's own sessions in every organization, for the month shown and the picked day's week. */
export function useMonthSessions(month: DateTime, selected: Option<DateTime>): MonthSessions {
  const userId = useAuthStore((s) => s.userId);
  const timezone = useUserTimezone();
  const window = busyWindow(month, selected);
  const read = useEnrichedCoachingSessionsForUser(
    userId,
    window.from,
    window.to,
    [CoachingSessionInclude.Relationship],
    undefined,
    undefined,
    undefined,
    timezone
  );
  const sessions = read.enrichedSessions;
  const busy = useMemo(() => busySessions(sessions, userId, timezone), [sessions, userId, timezone]);
  return { sessions, busy, availability: availabilityOf(read) };
}
