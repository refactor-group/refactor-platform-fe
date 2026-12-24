"use client";

import { useState } from "react";
import { DateTime } from "ts-luxon";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { dayCovered } from "@/lib/move-request";
import { startAt } from "@/lib/new-session-dialog-model";
import { typedNote } from "@/lib/request-sending";
import { type Availability, clashFor } from "@/lib/schedule-draft";
import { type BusySession, type UsualSlot, type WorkingHours, busyDuring, suggestTimes } from "@/lib/scheduling";
import { sessionStartIn } from "@/lib/session-window";
import type { BusyInterval } from "@/types/busy-times";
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
  busy: BusyInterval[];
  /** Whether the busy times around the picked day have been read. */
  availability: Availability;
  /** Where the known busy times end; days past it aren't known. */
  coveredTo: Option<DateTime>;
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

function unnamedBusy(intervals: BusyInterval[], timezone: string): BusySession[] {
  return intervals.map(({ start, end }, index) => ({
    id: String(index),
    personName: None,
    start: start.setZone(timezone),
    end: end.setZone(timezone),
  }));
}

export function useRequestDialog(input: RequestDialogInput) {
  const { minutes, usual, earliest, hintFor, availability, coveredTo, hours, existing } = input;
  const { onMonthChange, onDayChange, onSend } = input;
  const timezone = useUserTimezone();
  const now = DateTime.now().setZone(timezone);
  const requested = existing.some ? Some(existing.val.start.setZone(timezone)) : None;
  const [day, setDay] = useState<Option<DateTime>>(requested.some ? Some(requested.val.startOf("day")) : input.initialDay);
  const [time, setTime] = useState<Option<string>>(requested.some ? Some(requested.val.toFormat("HH:mm")) : None);
  const [month, setMonth] = useState((requested.some ? requested.val : input.initialMonth).startOf("month"));
  const [note, setNote] = useState(existing.some && existing.val.note.some ? existing.val.note.val : "");

  const busy = unnamedBusy(input.busy, timezone);
  // A session can run past midnight into a day that isn't known, which then shows nothing.
  const busyOn = (date: DateTime) => (dayCovered(date, coveredTo) ? busyDuring(busy, date) : []);
  const dayKnown = day.some && dayCovered(day.val, coveredTo);
  const checked = availability.kind === "loaded" && dayKnown;
  const picked = startAt(day, time);
  const coachBusy = checked && picked.some && clashFor({ start: picked.val, minutes }, busy, hours).some;
  const unfit = hintFor(picked);
  const hint = unfit.none && coachBusy ? Some("Choose another time.") : unfit;
  // An error doesn't stop a request, since the times may never load.
  const checking = picked.some && availability.kind === "loading";

  return {
    month,
    today: now,
    day,
    busyOn,
    /** The picked day, unless it's already over. */
    upcomingDay: day.some && day.val >= now.startOf("day") ? day : None,
    dayKnown,
    dayBusy: day.some ? busyOn(day.val) : [],
    // Until the coach's calendar is known, a taken time would be offered as free.
    suggestions:
      day.some && checked
        ? suggestTimes({ day: day.val, minutes, usual, coachStarts: [], busy, hours, now: earliest }).filter(
            (start) => hintFor(Some(start)).none
          )
        : [],
    time,
    picked,
    coachBusy,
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
