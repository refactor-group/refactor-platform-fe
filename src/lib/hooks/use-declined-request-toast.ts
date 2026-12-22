"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { CalendarClock } from "lucide-react";
import { useSWRConfig } from "swr";
import { coachingSessionKey } from "@/lib/api/coaching-sessions";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { declinedMessage, ownDeclinedRequest } from "@/lib/move-request";
import { otherParticipantOf } from "@/lib/participants";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { sessionStartIn } from "@/lib/session-window";
import { toast, ToastActionsLayout } from "@/lib/toast";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import { type MoveRequest, moveRequestFailureOf } from "@/types/move-request";
import { type Option, None, Some } from "@/types/option";

interface DeclinedRequestInput {
  session: CoachingSession;
  relationship: CoachingRelationshipWithUserNames;
}

/** Marks a request seen, and drops it from the cached session, which the next visit shows until its refetch lands. */
function useMarkRequestSeen(): (request: MoveRequest) => void {
  const { mutate } = useSWRConfig();
  return ({ id, coaching_session_id }) => {
    const forget = (session: CoachingSession | undefined) =>
      session?.move_request.some && session.move_request.val.id === id ? { ...session, move_request: None } : session;
    void MoveRequestApi.markSeen(coaching_session_id, id).match(
      () => void mutate<CoachingSession>(coachingSessionKey(coaching_session_id), forget, { revalidate: false }),
      (error) => console.error("Failed to mark a declined request seen:", moveRequestFailureOf(error))
    );
  };
}

/** Tells the requester, once per page visit, that their request was declined. Only closing it marks it seen. */
export function useDeclinedRequestToast(loaded: Option<DeclinedRequestInput>, isCancelled: boolean): void {
  const userId = useAuthStore((s) => s.userId);
  const zone = useUserTimezone();
  const markSeen = useMarkRequestSeen();
  const shown = useRef(new Set<Id>());
  const declined = loaded.some && !isCancelled ? ownDeclinedRequest(loaded.val.session, userId) : None;
  const declinedId = declined.some && declined.val.id;

  const show = useEffectEvent((): Option<string | number> => {
    if (loaded.none || declined.none || shown.current.has(declined.val.id)) return None;
    const request = declined.val;
    shown.current.add(request.id);
    const coach = otherParticipantOf(loaded.val.relationship, userId);
    const message = declinedMessage(coach.first_name, sessionStartIn(request.requested_start, zone));
    return Some(
      toast(message, {
        icon: CalendarClock,
        duration: Infinity,
        actionsLayout: ToastActionsLayout.WrapBelow,
        // The toast closes itself after its action, which runs onDismiss.
        action: { label: "Got it", onClick: () => {} },
        onDismiss: () => markSeen(request),
      })
    );
  });

  useEffect(() => {
    if (!declinedId) return;
    let toastId: Option<string | number> = None;
    // Deferred, so React's repeated development effect doesn't show and dismiss it first.
    const timer = setTimeout(() => {
      toastId = show();
    });
    return () => {
      clearTimeout(timer);
      if (toastId.some) toast.dismiss(toastId.val);
    };
  }, [declinedId]);
}
