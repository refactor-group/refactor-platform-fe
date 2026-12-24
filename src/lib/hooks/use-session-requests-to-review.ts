"use client";

import { requestsToReview, type ShownCoachingSessionRequest, toReviewMessage } from "@/lib/coaching-session-request";
import { useRequestMessage } from "@/lib/hooks/use-request-message";
import type { RequestReview } from "@/lib/hooks/use-request-review";
import { type ReviewSessionRequestInput, useReviewSessionRequest } from "@/lib/hooks/use-review-session-request";
import { type ListRead, useSessionRequestLink } from "@/lib/hooks/use-session-request-link";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";

interface SessionRequestsToReviewInput extends Omit<ReviewSessionRequestInput, "toReview"> {
  shown: ShownCoachingSessionRequest[];
  /** What `shown` comes from. */
  reads: ListRead[];
  /** Another dialog is open, so the message and the link wait. */
  held: boolean;
}

/** Opens Review from a request's card, the message about what's waiting, or an email's link. */
export function useSessionRequestsToReview({
  shown,
  now,
  reads,
  held,
  returnFocus,
}: SessionRequestsToReviewInput): RequestReview<ShownCoachingSessionRequest> {
  const zone = useUserTimezone();
  const toReview = requestsToReview(shown);
  const { review, open, answering } = useReviewSessionRequest({ toReview, now, returnFocus });
  const openReview = (request: ShownCoachingSessionRequest) => {
    closeMessage();
    review(request);
  };
  const link = useSessionRequestLink({ toReview, now, reads, answering, held, onFound: openReview });
  const closeMessage = useRequestMessage({
    message: toReviewMessage(toReview, zone),
    action: { label: "Review", onClick: () => openReview(toReview[0]) },
    held: held || link.pending || open.some,
  });
  return { review: openReview, open, answering };
}
