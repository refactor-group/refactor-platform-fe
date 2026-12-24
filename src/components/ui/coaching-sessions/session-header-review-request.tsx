"use client";

import type { DateTime } from "ts-luxon";
import { useSessionHeaderControls } from "@/lib/contexts/session-header-controls-context";
import { useRequestMessage } from "@/lib/hooks/use-request-message";
import { useReviewMoveRequest } from "@/lib/hooks/use-review-move-request";
import { type HeaderRequest, headerRequestMessage } from "@/lib/move-request";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSession } from "@/types/coaching-session";
import { type Option, None, Some } from "@/types/option";
import { MoveRequestReview } from "./move-request-review";
import { SessionHeaderRequestMark } from "./session-header-request-mark";

interface SessionHeaderReviewRequestProps {
  session: CoachingSession;
  relationship: CoachingRelationshipWithUserNames;
  /** None while there's nothing to answer; stay mounted, so an open dialog can say why it closed. */
  request: Option<HeaderRequest>;
  now: DateTime;
  zone: string;
  isCancelled: boolean;
}

/** The request waiting for the scheduler's answer: a mark and a message, which both open Review. */
export function SessionHeaderReviewRequest({ request, ...context }: SessionHeaderReviewRequestProps) {
  const { mark, focusMenu, focusMark } = useSessionHeaderControls();
  const { session, relationship, now, zone } = context;
  const { review, open } = useReviewMoveRequest({
    zone,
    currentOf: () => Some(context),
    // Moving removes the mark.
    focusForMove: focusMenu,
    returnFocus: focusMark,
  });
  const onReview = () => {
    if (request.none) return;
    closeMessage();
    review({ ...request.val, session, relationship });
  };
  const closeMessage = useRequestMessage({
    message: request.some ? Some(headerRequestMessage(request.val, zone)) : None,
    action: { label: "Review", onClick: onReview },
  });
  return (
    <>
      {request.some && <SessionHeaderRequestMark ref={mark} kind={request.val.kind} onClick={onReview} />}
      {open.some && <MoveRequestReview {...open.val} session={session} now={now} zone={zone} />}
    </>
  );
}
