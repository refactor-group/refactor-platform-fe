"use client";

import type { DateTime } from "ts-luxon";
import { scheduledMessage } from "@/components/ui/dashboard/session-change-message";
import { CoachingSessionRequestApi } from "@/lib/api/coaching-session-requests";
import { sessionRequestInterruption, type ShownCoachingSessionRequest } from "@/lib/coaching-session-request";
import { type RequestReview, useRequestReview } from "@/lib/hooks/use-request-review";
import { SESSION_REQUEST_RULES } from "@/lib/hooks/use-send-coaching-session-request";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { participantName } from "@/lib/participants";
import { useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import { sessionStartIn } from "@/lib/session-window";
import { toast } from "@/lib/toast";
import { None, Some } from "@/types/option";

export interface ReviewedSessionRequest extends ShownCoachingSessionRequest {
  /** Runs once Review closes. */
  returnFocus: () => void;
}

interface ReviewSessionRequestInput {
  shown: ShownCoachingSessionRequest[];
  /** What `shown` was worked out at. */
  now: DateTime;
}

/** The scheduler's review of a request for a new session. */
export function useReviewSessionRequest({ shown, now }: ReviewSessionRequestInput): RequestReview<ReviewedSessionRequest> {
  const zone = useUserTimezone();
  const openSchedule = useNewSessionDialogStore((s) => s.openSchedule);
  const toReview = shown.filter(({ kind }) => kind === "toReview");

  return useRequestReview({
    rules: SESSION_REQUEST_RULES,
    nameOf: ({ other }) => (userId) =>
      userId.some && userId.val !== other.id ? None : Some(participantName(other)),
    isOpen: ({ request }) => toReview.some((r) => r.request.id === request.id),
    interruptionMessage: (reviewed) => Some(sessionRequestInterruption(reviewed, toReview, now)),
    accept: ({ request }) => CoachingSessionRequestApi.accept(request.id),
    onAccepted: ({ request, other }) =>
      toast.success(
        scheduledMessage({
          personName: participantName(other),
          start: sessionStartIn(request.requested_start, zone),
          minutes: request.duration_minutes,
          repeat: { kind: "none" },
          otherMove: None,
        })
      ),
    decline: ({ request }, note) => CoachingSessionRequestApi.decline(request.id, note),
    onPickAnother: ({ request, other, returnFocus }) => {
      // The New session dialog returns focus to what had it.
      returnFocus();
      openSchedule(Some(sessionStartIn(request.requested_start, zone)), Some(other.id));
    },
    returnFocus: ({ returnFocus }) => returnFocus(),
  });
}
