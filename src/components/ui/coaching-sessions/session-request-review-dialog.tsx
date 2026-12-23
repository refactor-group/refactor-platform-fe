"use client";

import type { DateTime } from "ts-luxon";
import { useOwnBusyTimes } from "@/lib/hooks/use-own-busy-times";
import type { OpenReview } from "@/lib/hooks/use-request-review";
import type { ShownCoachingSessionRequest } from "@/lib/coaching-session-request";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { checkRequestedTime, shortStart } from "@/lib/move-request";
import { sessionStartIn } from "@/lib/session-window";
import { None } from "@/types/option";
import { RequestReviewDialog } from "./request-review-dialog";

interface SessionRequestReviewDialogProps extends OpenReview<ShownCoachingSessionRequest> {
  now: DateTime;
}

/** Where whoever schedules answers a request for a new session. Mount it only while open: it reads their calendar. */
export function SessionRequestReviewDialog({
  reviewed: { request, other },
  now,
  ...answers
}: SessionRequestReviewDialogProps) {
  const requested = sessionStartIn(request.requested_start, useUserTimezone());
  const minutes = request.duration_minutes;
  const calendar = useOwnBusyTimes({ start: requested, minutes });
  return (
    <RequestReviewDialog
      open
      title={`${other.first_name} asked for a session`}
      subtitle={None}
      times={[{ label: "Requested", start: requested, minutes, requested: true }]}
      check={checkRequestedTime({ exceptSessionId: None, requested, minutes, now, ...calendar })}
      acceptLabel={`Schedule ${shortStart(requested, now)}`}
      requesterFirstName={other.first_name}
      note={request.note}
      {...answers}
    />
  );
}
