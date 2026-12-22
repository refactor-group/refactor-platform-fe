"use client";

import { CoachingSessionInclude, useEnrichedCoachingSessionsForUser } from "@/lib/api/coaching-sessions";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { type Availability, availabilityOf, busySessions } from "@/lib/schedule-draft";
import type { BusySession, Slot } from "@/lib/scheduling";

/** The viewer's own sessions around a slot, in every organization. `slot.start` is in the display zone. */
export function useOwnBusyTimes({ start, minutes }: Slot): { busy: BusySession[]; availability: Availability } {
  const userId = useAuthStore((s) => s.userId);
  const zone = start.zoneName ?? "utc";
  const read = useEnrichedCoachingSessionsForUser(
    userId,
    // The day before too: a session late that evening can run past midnight.
    start.minus({ days: 1 }),
    start.plus({ minutes }),
    [CoachingSessionInclude.Relationship],
    undefined,
    undefined,
    undefined,
    zone
  );
  return { busy: busySessions(read.enrichedSessions, userId, zone), availability: availabilityOf(read) };
}
