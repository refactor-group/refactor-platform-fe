"use client";

import type { DateTime } from "ts-luxon";
import { useEnrichedCoachingSessionsForUser } from "@/lib/api/coaching-sessions";
import { KEEP_WHILE_LOADING } from "@/lib/api/swr-options";
import { cancelledSessionMessage } from "@/lib/coaching-session-page-state";
import type { OpenReview } from "@/lib/hooks/use-request-review";
import { useReviewMoveRequest } from "@/lib/hooks/use-review-move-request";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { headerRequest, type SessionMoveRequest } from "@/lib/move-request";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { toast } from "@/lib/toast";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import { None, type Option, Some } from "@/types/option";

/** Requests about sessions further ahead show only on the session's page. */
const DAYS_AHEAD = 90;

interface SessionMoveRequestsInput {
  organizationId: Option<Id>;
  /** The organization's. */
  relationships: CoachingRelationshipWithUserNames[];
  now: DateTime;
  /** Focuses something that stays once Review closes. */
  returnFocus: () => void;
}

export interface SessionMoveRequestsModel {
  /** What the viewer is told about a move, soonest session first. */
  requests: SessionMoveRequest[];
  review: (request: SessionMoveRequest) => void;
  /** None while Review is closed; `session` is as it is now. */
  open: Option<OpenReview<SessionMoveRequest> & { session: CoachingSession }>;
  /** From Review opening until whatever follows it has opened, or its answer has landed. */
  reviewing: boolean;
}

/** Requests to move the viewer's upcoming sessions, their answers, and Review. */
export function useSessionMoveRequests(input: SessionMoveRequestsInput): SessionMoveRequestsModel {
  const { organizationId, relationships, now, returnFocus } = input;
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
    organizationId.some ? organizationId.val : undefined,
    // A new day or zone mustn't look like every session is gone. Another organization's match no relationship here.
    KEEP_WHILE_LOADING
  );
  const requests = sessions.flatMap((session) => {
    const relationship = relationships.find((r) => r.id === session.coaching_relationship_id);
    if (!relationship) return [];
    const request = headerRequest({ session, relationship, userId, now, isCancelled: false });
    return request.some && request.val.kind !== "waiting" ? [{ ...request.val, session, relationship }] : [];
  });

  const latest = ({ session: { id } }: SessionMoveRequest) => sessions.find((s) => s.id === id);
  const { review, open, answering } = useReviewMoveRequest({
    zone,
    currentOf: (reviewed) => {
      const session = latest(reviewed);
      return session ? Some({ session, now, isCancelled: false }) : None;
    },
    focusForMove: returnFocus,
    returnFocus,
    onCancelled: (reason) => toast(cancelledSessionMessage(reason)),
  });
  return {
    requests,
    review,
    open: open.some ? Some({ ...open.val, session: latest(open.val.reviewed) ?? open.val.reviewed.session }) : None,
    reviewing: answering.length > 0,
  };
}
