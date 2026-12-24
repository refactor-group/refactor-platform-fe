import { useMemo } from "react";
import type { DateTime } from "ts-luxon";
import { type BusyTimesState, type BusyTimesSubject, useBusyTimes } from "@/lib/api/busy-times";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { busyTimesWindow, dayCovered } from "@/lib/move-request";
import { type CalendarState, type PersonCalendar, unnamedBusy } from "@/lib/person-calendar";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { type Option, None, Some } from "@/types/option";

/** The months to read: the one showing, and the picked day's. */
export interface CalendarMonths {
  shown: DateTime;
  picked: DateTime;
}

/** The backend refuses a month that's all past or too far ahead, so neither is asked for. */
type MonthRead = BusyTimesState | { kind: "past" } | { kind: "tooFar" };

const PAST: MonthRead = { kind: "past" };
const TOO_FAR: MonthRead = { kind: "tooFar" };

const NOT_READ: PersonCalendar = { busy: [], calendarOn: () => ({ kind: "notRead" }) };

const monthOf = (day: DateTime): string => day.toFormat("yyyy-MM");

function useMonthRead(subject: Option<BusyTimesSubject>, month: Option<DateTime>, now: DateTime): MonthRead {
  const window = month.some ? busyTimesWindow(month.val, now) : None;
  const read = useBusyTimes(subject.some && window.some ? Some({ ...subject.val, window: window.val }) : None);
  if (month.none || window.some) return read;
  return month.val.endOf("month") < now ? PAST : TOO_FAR;
}

function stateOn(day: DateTime, read: MonthRead): CalendarState {
  switch (read.kind) {
    case "loading":
      return { kind: "checking" };
    case "error":
      return { kind: "failed" };
    case "loaded":
      return { kind: dayCovered(day, read.times.to) ? "known" : "unknown" };
    case "past":
      return { kind: "notRead" };
    case "tooFar":
      return { kind: "unknown" };
    default: {
      const _exhaustive: never = read;
      throw new Error(`Unhandled month read: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/**
 * When a person is busy, in the display zone. Nothing is read without a subject or months, nor for
 * the viewer, whose own busy times the backend refuses.
 */
export function usePersonBusyTimes(
  subject: Option<BusyTimesSubject>,
  months: Option<CalendarMonths>,
  now: DateTime
): PersonCalendar {
  const viewerId = useAuthStore((s) => s.userId);
  const timezone = useUserTimezone();
  const asked = subject.some && subject.val.userId !== viewerId && months.some ? subject : None;
  const shown = useMonthRead(asked, months.some ? Some(months.val.shown) : None, now);
  const picked = useMonthRead(asked, months.some ? Some(months.val.picked) : None, now);

  // Plain values, so the calendar changes only when what it says does.
  const personId = asked.some ? asked.val.userId : undefined;
  const shownMonth = months.some ? monthOf(months.val.shown) : undefined;
  const pickedMonth = months.some ? monthOf(months.val.picked) : undefined;
  return useMemo(() => {
    if (personId === undefined) return NOT_READ;
    const intervals = [shown, picked].flatMap((read) => (read.kind === "loaded" ? read.times.busy : []));
    return {
      busy: unnamedBusy(personId, intervals, timezone),
      calendarOn: (day) => {
        const month = monthOf(day);
        if (month === pickedMonth) return stateOn(day, picked);
        return month === shownMonth ? stateOn(day, shown) : { kind: "notRead" };
      },
    };
  }, [personId, shownMonth, pickedMonth, shown, picked, timezone]);
}
