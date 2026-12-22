"use client";

import { type RefObject, useRef } from "react";
import type { DateTime } from "ts-luxon";
import { useKeepHeaderFocus } from "@/lib/hooks/use-keep-header-focus";
import { useOwnBusyTimes } from "@/lib/hooks/use-own-busy-times";
import { type OpenReview, useReviewMoveRequest } from "@/lib/hooks/use-review-move-request";
import type { RequestToReview } from "@/lib/move-request";
import { sessionStartIn } from "@/lib/session-window";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSession } from "@/types/coaching-session";
import type { Option } from "@/types/option";
import { MoveRequestReviewDialog } from "./move-request-review-dialog";
import { SessionHeaderMoveRequest } from "./session-header-move-request";

interface SessionHeaderReviewRequestProps {
  session: CoachingSession;
  relationship: CoachingRelationshipWithUserNames;
  /** None while there's nothing to answer; stay mounted, so an open dialog can say why it closed. */
  request: Option<RequestToReview>;
  now: DateTime;
  zone: string;
  isCancelled: boolean;
}

/** The request waiting for the scheduler's answer, with Review. */
export function SessionHeaderReviewRequest({ request, ...context }: SessionHeaderReviewRequestProps) {
  const button = useRef<HTMLButtonElement>(null);
  const { review, open } = useReviewMoveRequest({ ...context, button });
  const { session, now, zone } = context;
  return (
    <>
      {request.some && (
        <RequestLine button={button} request={request.val} zone={zone} onReview={() => review(request.val)} />
      )}
      {open.some && <ReviewDialog {...open.val} session={session} now={now} zone={zone} />}
    </>
  );
}

interface RequestLineProps {
  button: RefObject<HTMLButtonElement | null>;
  request: RequestToReview;
  zone: string;
  onReview: () => void;
}

function RequestLine({ button, request: { request, requester }, zone, onReview }: RequestLineProps) {
  useKeepHeaderFocus(button, false);
  return (
    <SessionHeaderMoveRequest
      ref={button}
      viewer={{ kind: "scheduler", requesterFirstName: requester.first_name, onReview }}
      requestedStart={sessionStartIn(request.requested_start, zone)}
      zone={zone}
    />
  );
}

type ReviewDialogProps = OpenReview & Pick<SessionHeaderReviewRequestProps, "session" | "now" | "zone">;

/** Mounted only while open, so the busy read waits until then. */
function ReviewDialog({ reviewed: { request, requester }, session, now, zone, ...answers }: ReviewDialogProps) {
  const requested = sessionStartIn(request.requested_start, zone);
  const minutes = session.duration_minutes;
  const calendar = useOwnBusyTimes({ start: requested, minutes });
  return (
    <MoveRequestReviewDialog
      open
      requesterFirstName={requester.first_name}
      sessionTitle={session.title}
      sessionId={session.id}
      current={sessionStartIn(session.date, zone)}
      requested={requested}
      minutes={minutes}
      note={request.note}
      now={now}
      zone={zone}
      {...calendar}
      {...answers}
    />
  );
}
