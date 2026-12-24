"use client";

import { useState } from "react";
import { DateTime } from "ts-luxon";
import { useMonthSessions } from "@/lib/hooks/use-month-sessions";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { startAt } from "@/lib/new-session-dialog-model";
import { type CalendarState, type PersonCalendar, type PersonClash, personClash } from "@/lib/person-calendar";
import { typedNote } from "@/lib/request-sending";
import type { Availability } from "@/lib/schedule-draft";
import { type BusySession, type UsualSlot, type WorkingHours, busyDuring } from "@/lib/scheduling";
import { personClashLine } from "@/lib/scheduling-copy";
import { sessionStartIn } from "@/lib/session-window";
import { suggestedTimes } from "@/lib/suggested-times";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

/** What the dialog asks for, before it's sent. */
export interface RequestDraft {
  start: DateTime;
  note: Option<string>;
}

/** What a request already asks for, to change it. */
export function draftOf(request: { requested_start: string; note: Option<string> }, zone: string): RequestDraft {
  return { start: sessionStartIn(request.requested_start, zone), note: request.note };
}

export interface RequestDialogInput {
  coachFirstName: string;
  /** The month shown first, unless a request is being changed. */
  initialMonth: DateTime;
  /** The day already picked, unless a request is being changed. */
  initialDay: Option<DateTime>;
  /** The day and time suggested first. */
  usual: Option<UsualSlot>;
  /** Suggested times start from here. */
  earliest: DateTime;
  /** Why the picked time can't be asked for. */
  hintFor: (picked: Option<DateTime>) => Option<string>;
  minutes: number;
  /** The coach's. */
  calendar: PersonCalendar;
  /** The viewer's own session that doesn't count as busy, the one being moved. */
  exceptSessionId: Option<Id>;
  /** The viewer's working hours, which the suggested times stay within. */
  hours: WorkingHours;
  /** The open request being changed. */
  existing: Option<RequestDraft>;
  /** The calendar moved to another month, whose busy times the caller may need to load. */
  onMonthChange: (month: DateTime) => void;
  /** Another day was picked; it keeps needing its busy times when the calendar moves on. */
  onDayChange: (day: DateTime) => void;
  onSend: (request: RequestDraft) => void;
}

const UNREAD: CalendarState = { kind: "notRead" };

/** The coach's line first; the viewer's own calendar only informs. */
function requestLine(
  coachClash: PersonClash,
  ownClash: boolean,
  own: Availability,
  coachFirstName: string
): Option<string> {
  const coachLine = personClashLine(coachClash, coachFirstName);
  if (coachLine.some) return coachLine;
  if (own.kind === "error") return Some("Couldn't check your calendar.");
  return ownClash ? Some("You have another session then.") : None;
}

export function useRequestDialog(input: RequestDialogInput) {
  const { minutes, usual, earliest, hintFor, calendar, coachFirstName, exceptSessionId, hours, existing } = input;
  const { onMonthChange, onDayChange, onSend } = input;
  const timezone = useUserTimezone();
  const now = DateTime.now().setZone(timezone);
  const requested = existing.some ? Some(existing.val.start.setZone(timezone)) : None;
  const [day, setDay] = useState<Option<DateTime>>(requested.some ? Some(requested.val.startOf("day")) : input.initialDay);
  const [time, setTime] = useState<Option<string>>(requested.some ? Some(requested.val.toFormat("HH:mm")) : None);
  const [month, setMonth] = useState((requested.some ? requested.val : input.initialMonth).startOf("month"));
  const [note, setNote] = useState(existing.some && existing.val.note.some ? existing.val.note.val : "");

  // By the picked day once there is one, so paging the month never forgets what's known about it.
  const own = useMonthSessions(day.some ? day.val : month, day);
  const ownBusy = own.busy.filter(({ id }) => exceptSessionId.none || id !== exceptSessionId.val);
  // A session can run past midnight into a day that isn't known, which then shows nothing.
  const busyOn = (date: DateTime) =>
    calendar.calendarOn(date).kind === "known" ? busyDuring(calendar.busy, date) : [];
  const coachDay = day.some ? calendar.calendarOn(day.val) : UNREAD;
  const picked = startAt(day, time);
  const clashIn = (busy: BusySession[]): PersonClash =>
    picked.some ? personClash({ start: picked.val, minutes }, busy) : "none";
  const coachClash = coachDay.kind === "known" ? clashIn(calendar.busy) : "none";
  const unfit = hintFor(picked);
  const hint = unfit.none && coachClash !== "none" ? Some("Choose another time.") : unfit;
  // An error doesn't stop a request, since the times may never load.
  const checking = picked.some && coachDay.kind === "checking";

  return {
    month,
    today: now,
    day,
    busyOn,
    /** The picked day, unless it's already over. */
    upcomingDay: day.some && day.val >= now.startOf("day") ? day : None,
    coachDay,
    dayBusy: day.some ? busyOn(day.val) : [],
    // Until both calendars are known, a taken time would be offered as free.
    suggestions:
      day.some && coachDay.kind === "known" && own.availability.kind !== "loading"
        ? suggestedTimes({
            day: day.val,
            minutes,
            usual,
            coachStarts: [],
            own: ownBusy,
            calendar,
            hours,
            now: earliest,
          }).filter((start) => hintFor(Some(start)).none)
        : [],
    time,
    picked,
    line: requestLine(coachClash, clashIn(ownBusy) !== "none", own.availability, coachFirstName),
    checking,
    note,
    hint,
    onSelectDay: (next: DateTime) => {
      setDay(Some(next));
      onDayChange(next);
    },
    onMonthChange: (next: DateTime) => {
      setMonth(next);
      onMonthChange(next);
    },
    onTimeChange: (next: string) => setTime(Some(next)),
    onNoteChange: setNote,
    send: () => {
      if (picked.some && hint.none && !checking) onSend({ start: picked.val, note: typedNote(note) });
    },
  };
}
