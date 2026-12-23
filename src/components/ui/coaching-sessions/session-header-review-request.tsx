"use client";

import type { DateTime } from "ts-luxon";
import { useSessionHeaderControls } from "@/lib/contexts/session-header-controls-context";
import { useOwnBusyTimes } from "@/lib/hooks/use-own-busy-times";
import { useRequestMessage } from "@/lib/hooks/use-request-message";
import type { OpenReview } from "@/lib/hooks/use-request-review";
import { useReviewMoveRequest } from "@/lib/hooks/use-review-move-request";
import { type HeaderRequest, headerRequestMessage } from "@/lib/move-request";
import { sessionStartIn } from "@/lib/session-window";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSession } from "@/types/coaching-session";
import { type Option, None, Some } from "@/types/option";
import { MoveRequestReviewDialog } from "./move-request-review-dialog";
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
  const { mark } = useSessionHeaderControls();
  const { review, open } = useReviewMoveRequest(context);
  const { session, now, zone } = context;
  const onReview = () => {
    if (request.none) return;
    closeMessage();
    review(request.val);
  };
  const closeMessage = useRequestMessage({
    message: request.some ? Some(headerRequestMessage(request.val, zone)) : None,
    action: { label: "Review", onClick: onReview },
  });
  return (
    <>
      {request.some && <SessionHeaderRequestMark ref={mark} kind={request.val.kind} onClick={onReview} />}
      {open.some && <ReviewDialog {...open.val} session={session} now={now} zone={zone} />}
    </>
  );
}

type ReviewDialogProps = OpenReview<HeaderRequest> & Pick<SessionHeaderReviewRequestProps, "session" | "now" | "zone">;

/** Mounted only while open, so the busy read waits until then. */
function ReviewDialog({ reviewed: { request, other }, session, now, zone, onAccept, ...answers }: ReviewDialogProps) {
  const requested = sessionStartIn(request.requested_start, zone);
  const minutes = session.duration_minutes;
  const calendar = useOwnBusyTimes({ start: requested, minutes });
  return (
    <MoveRequestReviewDialog
      open
      requesterFirstName={other.first_name}
      sessionTitle={session.title}
      sessionId={session.id}
      current={sessionStartIn(session.date, zone)}
      requested={requested}
      minutes={minutes}
      note={request.note}
      now={now}
      zone={zone}
      {...calendar}
      onMove={onAccept}
      {...answers}
    />
  );
}
