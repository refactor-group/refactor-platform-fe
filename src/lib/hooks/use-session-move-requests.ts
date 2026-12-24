"use client";

import type { DateTime } from "ts-luxon";
import { useEnrichedCoachingSessionsForUser } from "@/lib/api/coaching-sessions";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { headerRequest, type SessionMoveRequest } from "@/lib/move-request";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import type { Option } from "@/types/option";

/** Requests about sessions further ahead show only on the session's page. */
const DAYS_AHEAD = 90;

interface SessionMoveRequestsInput {
  organizationId: Option<Id>;
  /** The organization's. */
  relationships: CoachingRelationshipWithUserNames[];
  now: DateTime;
}

interface SessionMoveRequests {
  sessions: CoachingSession[];
  /** What the viewer is told about a move, soonest session first. */
  requests: SessionMoveRequest[];
}

/** Requests to move the viewer's upcoming sessions, and their answers. */
export function useSessionMoveRequests({ organizationId, relationships, now }: SessionMoveRequestsInput): SessionMoveRequests {
  const userId = useAuthStore((s) => s.userId);
  const zone = useUserTimezone();
  const today = now.setZone(zone);
  const { enrichedSessions: sessions } = useEnrichedCoachingSessionsForUser(
    organizationId.some ? userId : null,
    today,
    today.plus({ days: DAYS_AHEAD }),
    undefined,
    "date",
    "asc",
    undefined,
    zone,
    organizationId.some ? organizationId.val : undefined
  );
  const requests = sessions.flatMap((session) => {
    const relationship = relationships.find((r) => r.id === session.coaching_relationship_id);
    if (!relationship) return [];
    const request = headerRequest({ session, relationship, userId, now, isCancelled: false });
    return request.some && request.val.kind !== "waiting" ? [{ ...request.val, session, relationship }] : [];
  });
  return { sessions, requests };
}
