"use client";

import { DateTime } from "ts-luxon";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { MOVE_REQUEST_TITLE, moveRequestHint } from "@/lib/move-request";
import { usualSlot } from "@/lib/scheduling";
import { timeOfDay, weekdayDate } from "@/lib/session-window";
import { countOf } from "@/types/general";
import { None, Some } from "@/types/option";
import { RequestDialog, type RequestDialogProps } from "./request-dialog";

type SuppliedHere =
  | "title"
  | "summary"
  | "aboveCalendar"
  | "initialMonth"
  | "initialDay"
  | "usual"
  | "earliest"
  | "hintFor";

interface MoveRequestDialogProps extends Omit<RequestDialogProps, SuppliedHere> {
  /** The session's current time. */
  start: DateTime;
}

/** Asks the coach for another day and time. The caller sends it. */
export function MoveRequestDialog({ start, ...props }: MoveRequestDialogProps) {
  const timezone = useUserTimezone();
  const now = DateTime.now().setZone(timezone);
  const current = start.setZone(timezone);
  return (
    <RequestDialog
      {...props}
      title={MOVE_REQUEST_TITLE}
      summary={`Now ${weekdayDate(current)} at ${timeOfDay(current)}, ${countOf(props.minutes, "minute")}`}
      initialMonth={current}
      initialDay={None}
      usual={usualSlot(Some(current), [])}
      earliest={now}
      hintFor={(picked) => moveRequestHint(picked, current, now)}
    />
  );
}
