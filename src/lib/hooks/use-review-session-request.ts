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
import type { Id } from "@/types/general";
import { None, Some } from "@/types/option";

export interface ReviewSessionRequestInput {
  /** The requests waiting for the viewer's answer. */
  toReview: ShownCoachingSessionRequest[];
  /** What `toReview` was worked out at. */
  now: DateTime;
  /** Runs once Review of that request closes. */
  returnFocus: (requestId: Id) => void;
}

/** The scheduler's review of a request for a new session. */
export function useReviewSessionRequest({
  toReview,
  now,
  returnFocus,
}: ReviewSessionRequestInput): RequestReview<ShownCoachingSessionRequest> {
  const zone = useUserTimezone();
  const openForSessionRequest = useNewSessionDialogStore((s) => s.openForSessionRequest);
  const newSession = useNewSessionDialogStore((s) => s.open);

  const review: RequestReview<ShownCoachingSessionRequest> = useRequestReview({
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
    onPickAnother: ({ request, other }) =>
      openForSessionRequest({ asked: request, requester: other, returnFocus: () => returnFocus(request.id) }),
    returnFocus: ({ request }) => returnFocus(request.id),
  });
  const scheduling = newSession.some && newSession.val.request.kind === "answer" ? [newSession.val.request.asked.id] : [];
  return { ...review, answering: [...review.answering, ...scheduling] };
}
