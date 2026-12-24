"use client";

import { useMemo } from "react";
import type { DateTime } from "ts-luxon";
import { useCoachingSessionRequestList } from "@/lib/api/coaching-session-requests";
import { type ShownCoachingSessionRequest, shownCoachingSessionRequest } from "@/lib/coaching-session-request";
import { useNow } from "@/lib/hooks/use-now";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

interface CoachingSessionRequests {
  requests: CoachingSessionRequest[];
  /** The ones with something to show the viewer. */
  shown: ShownCoachingSessionRequest[];
  /** What `shown` was worked out at. */
  now: DateTime;
  isLoading: boolean;
  isError: unknown;
  refresh: () => Promise<unknown>;
}

/** The organization's requests, read for the whole dashboard. `relationships` are the organization's, once loaded. */
export function useCoachingSessionRequests(
  organizationId: Option<Id>,
  relationships: CoachingRelationshipWithUserNames[]
): CoachingSessionRequests {
  const userId = useAuthStore((s) => s.userId);
  const now = useNow(30_000);
  // An older backend sends no default duration, and has no requests to read.
  const supported = relationships.some((r) => r.default_coaching_session_duration_minutes.some);
  const { requests, ...read } = useCoachingSessionRequestList(
    supported && organizationId.some ? Some({ userId, organizationId: organizationId.val }) : None
  );
  const shown = useMemo(
    () =>
      requests.flatMap((request) => {
        const relationship = relationships.find((r) => r.id === request.coaching_relationship_id);
        const current = relationship ? shownCoachingSessionRequest({ request, relationship, userId, now }) : None;
        return current.some ? [current.val] : [];
      }),
    [requests, relationships, userId, now]
  );
  return { requests, shown, now, ...read };
}
