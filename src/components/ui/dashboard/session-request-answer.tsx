"use client";

import { useCoachingSession } from "@/lib/api/coaching-sessions";
import { answerMessage, type ShownCoachingSessionRequest } from "@/lib/coaching-session-request";
import { useCancelledCoachingSession } from "@/lib/hooks/use-cancelled-coaching-session";
import { useMarkCoachingSessionRequestSeen } from "@/lib/hooks/use-mark-request-seen";
import { useRequestMessage } from "@/lib/hooks/use-request-message";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { type CoachingSessionRequest, CoachingSessionRequestStatus } from "@/types/coaching-session-request";
import { type Option, None, Some } from "@/types/option";

/** What's known of the session that came of a request; `start` is naive UTC. */
type AnswerSession = { kind: "loading" } | { kind: "canceled" } | { kind: "settled"; start: Option<string> };

function useAnswerSession({ coaching_session_id: id, status }: CoachingSessionRequest): AnswerSession {
  const { loadedCoachingSession: session, isError } = useCoachingSession(id.some ? id.val : "", {
    // It may have moved since it was cached.
    revalidateIfStale: true,
  });
  const canceled = useCancelledCoachingSession(id, isError).some;
  // A canceled session's id is cleared from its request; a decline never had one.
  if (canceled || (id.none && status !== CoachingSessionRequestStatus.Declined)) return { kind: "canceled" };
  if (session.some) return { kind: "settled", start: Some(session.val.date) };
  return id.none || isError ? { kind: "settled", start: None } : { kind: "loading" };
}

/** Tells the requester what became of one request, until they say OK. */
export function SessionRequestAnswer({ shown }: { shown: ShownCoachingSessionRequest }) {
  const zone = useUserTimezone();
  const markSeen = useMarkCoachingSessionRequestSeen();
  const session = useAnswerSession(shown.request);
  useRequestMessage({
    message: session.kind === "settled" ? Some(answerMessage(shown, zone, session.start)) : None,
    action: { label: "OK", onClick: () => markSeen(shown.request) },
  });
  return null;
}
