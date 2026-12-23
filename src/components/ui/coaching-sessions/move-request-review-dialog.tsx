"use client";

import type { DateTime } from "ts-luxon";
import { checkRequestedTime, moveToLabel, type RequestedTimeInput } from "@/lib/move-request";
import type { Id } from "@/types/general";
import { type Option, Some } from "@/types/option";
import { RequestReviewDialog, type RequestReviewDialogProps } from "./request-review-dialog";

type SuppliedHere = "title" | "subtitle" | "times" | "check" | "acceptLabel" | "onAccept";

interface MoveRequestReviewDialogProps
  extends Omit<RequestReviewDialogProps, SuppliedHere>,
    Omit<RequestedTimeInput, "exceptSessionId"> {
  sessionId: Id;
  sessionTitle: Option<string>;
  current: DateTime;
  zone: string;
  onMove: () => void;
}

/** Where whoever schedules answers a request to move a session. The caller sends the answer. */
export function MoveRequestReviewDialog({
  sessionId,
  sessionTitle,
  current,
  requested: requestedStart,
  minutes,
  now,
  busy,
  availability,
  zone,
  onMove,
  ...props
}: MoveRequestReviewDialogProps) {
  const requested = requestedStart.setZone(zone);
  return (
    <RequestReviewDialog
      {...props}
      title={`${props.requesterFirstName} asked for a new time`}
      subtitle={sessionTitle}
      times={[
        { label: "Current", start: current.setZone(zone), minutes, requested: false },
        { label: "Requested", start: requested, minutes, requested: true },
      ]}
      check={checkRequestedTime({ exceptSessionId: Some(sessionId), requested, minutes, now, busy, availability })}
      acceptLabel={moveToLabel(requested, now)}
      onAccept={onMove}
    />
  );
}
