import { DateTime } from "ts-luxon";
import { type BusyTimesState, type BusyTimesSubject, useBusyTimes } from "@/lib/api/busy-times";
import { busyTimesWindow } from "@/lib/move-request";
import type { Availability } from "@/lib/schedule-draft";
import type { BusyInterval, BusyTimes } from "@/types/busy-times";
import { type Option, None, Some } from "@/types/option";

/** The months the request dialog needs: the one showing, and the picked day's. */
export interface CalendarMonths {
  shown: DateTime;
  picked: DateTime;
}

export interface CoachBusyTimes {
  /** Across both months. */
  busy: BusyInterval[];
  /** For the picked day's month. */
  availability: Availability;
  /** Where the later read ends. */
  coveredTo: Option<DateTime>;
}

function loadedTimes(read: BusyTimesState): BusyTimes[] {
  return read.kind === "loaded" ? [read.times] : [];
}

/** Two reads can hold the same stretch. */
function unique(busy: BusyInterval[]): BusyInterval[] {
  return [...new Map(busy.map((b) => [`${b.start.toMillis()}-${b.end.toMillis()}`, b])).values()];
}

/** `months` is None while the dialog is closed, when nothing is read. */
export function useCoachBusyTimes(
  subject: BusyTimesSubject,
  months: Option<CalendarMonths>,
  now: DateTime
): CoachBusyTimes {
  const pickedWindow = months.some ? busyTimesWindow(months.val.picked, now) : None;
  const shown = useBusyTimes({ ...subject, window: months.some ? busyTimesWindow(months.val.shown, now) : None });
  const picked = useBusyTimes({ ...subject, window: pickedWindow });
  const known = [...loadedTimes(shown), ...loadedTimes(picked)];
  const latest = DateTime.max(...known.map(({ to }) => to));
  return {
    busy: unique(known.flatMap(({ busy }) => busy)),
    availability: { kind: pickedWindow.some ? picked.kind : "loaded" },
    coveredTo: latest ? Some(latest) : None,
  };
}
