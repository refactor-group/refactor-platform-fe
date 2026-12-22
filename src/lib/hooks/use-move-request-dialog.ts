"use client";

import { useState } from "react";
import { DateTime } from "ts-luxon";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { dayCovered, moveRequestHint } from "@/lib/move-request";
import { startAt } from "@/lib/new-session-dialog-model";
import { type Availability, clashFor } from "@/lib/schedule-draft";
import { type BusySession, type WorkingHours, busyDuring, suggestTimes } from "@/lib/scheduling";
import { timeOfDay, weekdayDate } from "@/lib/session-window";
import type { BusyInterval } from "@/types/busy-times";
import { countOf } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

/** What the dialog asks for, before it's sent. */
export interface MoveRequestDraft {
  start: DateTime;
  note: Option<string>;
}

export interface MoveRequestDialogInput {
  start: DateTime;
  minutes: number;
  busy: BusyInterval[];
  /** Whether the busy times around the picked day have been read. */
  availability: Availability;
  /** Where the known busy times end; days past it aren't known. */
  coveredTo: Option<DateTime>;
  /** The viewer's working hours, which the suggested times stay within. */
  hours: WorkingHours;
  /** The open request being changed. */
  existing: Option<MoveRequestDraft>;
  /** The calendar moved to another month, whose busy times the caller may need to load. */
  onMonthChange: (month: DateTime) => void;
  /** Another day was picked; it keeps needing its busy times when the calendar moves on. */
  onDayChange: (day: DateTime) => void;
  onSend: (request: MoveRequestDraft) => void;
}

function unnamedBusy(intervals: BusyInterval[], timezone: string): BusySession[] {
  return intervals.map(({ start, end }, index) => ({
    id: String(index),
    personName: None,
    start: start.setZone(timezone),
    end: end.setZone(timezone),
  }));
}

export function useMoveRequestDialog(input: MoveRequestDialogInput) {
  const { minutes, availability, coveredTo, hours, existing, onMonthChange, onDayChange, onSend } = input;
  const timezone = useUserTimezone();
  const now = DateTime.now().setZone(timezone);
  const current = input.start.setZone(timezone);
  const requested = existing.some ? Some(existing.val.start.setZone(timezone)) : None;
  const [day, setDay] = useState<Option<DateTime>>(requested.some ? Some(requested.val.startOf("day")) : None);
  const [time, setTime] = useState<Option<string>>(requested.some ? Some(requested.val.toFormat("HH:mm")) : None);
  const [month, setMonth] = useState((requested.some ? requested.val : current).startOf("month"));
  const [note, setNote] = useState(existing.some && existing.val.note.some ? existing.val.note.val : "");

  const busy = unnamedBusy(input.busy, timezone);
  // A session can run past midnight into a day that isn't known, which then shows nothing.
  const busyOn = (date: DateTime) => (dayCovered(date, coveredTo) ? busyDuring(busy, date) : []);
  const dayKnown = day.some && dayCovered(day.val, coveredTo);
  const checked = availability.kind === "loaded" && dayKnown;
  const picked = startAt(day, time);
  const hint = moveRequestHint(picked, current, now);
  const usual = Some({ weekday: current.weekday, minute: current.hour * 60 + current.minute });

  return {
    currently: `Now ${weekdayDate(current)} at ${timeOfDay(current)}, ${countOf(minutes, "minute")}`,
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
        ? suggestTimes({ day: day.val, minutes, usual, coachStarts: [], busy, hours, now }).filter(
            (start) => start.toMillis() !== current.toMillis()
          )
        : [],
    time,
    coachBusy: checked && picked.some && clashFor({ start: picked.val, minutes }, busy, hours).some,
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
      const text = note.trim();
      if (picked.some && hint.none) onSend({ start: picked.val, note: text ? Some(text) : None });
    },
  };
}
