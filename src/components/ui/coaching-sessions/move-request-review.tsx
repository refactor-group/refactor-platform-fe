"use client";

import type { DateTime } from "ts-luxon";
import { useOwnBusyTimes } from "@/lib/hooks/use-own-busy-times";
import type { OpenReview } from "@/lib/hooks/use-request-review";
import type { SessionMoveRequest } from "@/lib/move-request";
import { sessionStartIn } from "@/lib/session-window";
import type { CoachingSession } from "@/types/coaching-session";
import { MoveRequestReviewDialog } from "./move-request-review-dialog";

interface MoveRequestReviewProps extends OpenReview<SessionMoveRequest> {
  /** As it is now, since its title can change meanwhile. */
  session: CoachingSession;
  now: DateTime;
  zone: string;
}

/** The open Review dialog, checked against the viewer's calendar. Mounted only while open, so that read waits until then. */
export function MoveRequestReview({ reviewed, session, now, zone, onAccept, ...answers }: MoveRequestReviewProps) {
  const { request, other } = reviewed;
  const requested = sessionStartIn(request.requested_start, zone);
  const minutes = session.duration_minutes;
  const calendar = useOwnBusyTimes({ start: requested, minutes });
  return (
    <MoveRequestReviewDialog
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
