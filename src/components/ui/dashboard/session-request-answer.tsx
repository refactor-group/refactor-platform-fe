"use client";

import { useCoachingSession } from "@/lib/api/coaching-sessions";
import { answerMessage, type ShownCoachingSessionRequest } from "@/lib/coaching-session-request";
import { useMarkCoachingSessionRequestSeen } from "@/lib/hooks/use-mark-request-seen";
import { useRequestMessage } from "@/lib/hooks/use-request-message";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { type Option, None, Some } from "@/types/option";

/** The naive UTC start of the session scheduled instead. */
type InsteadStart = { kind: "loading" } | { kind: "settled"; start: Option<string> };

function useInsteadStart({ kind, request }: ShownCoachingSessionRequest): InsteadStart {
  const id = kind === "scheduledInstead" ? request.coaching_session_id : None;
  const { loadedCoachingSession: session, isError } = useCoachingSession(id.some ? id.val : "");
  if (session.some) return { kind: "settled", start: Some(session.val.date) };
  return id.none || isError ? { kind: "settled", start: None } : { kind: "loading" };
}

/** Tells the requester what became of one request, until they say OK. */
export function SessionRequestAnswer({ shown }: { shown: ShownCoachingSessionRequest }) {
  const zone = useUserTimezone();
  const markSeen = useMarkCoachingSessionRequestSeen();
  const instead = useInsteadStart(shown);
  useRequestMessage({
    message: instead.kind === "settled" ? Some(answerMessage(shown, zone, instead.start)) : None,
    action: { label: "OK", onClick: () => markSeen(shown.request) },
  });
  return null;
}
