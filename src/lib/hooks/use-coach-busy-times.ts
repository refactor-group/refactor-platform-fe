import type { DateTime } from "ts-luxon";
import { type BusyTimesState, useBusyTimes } from "@/lib/api/move-requests";
import { busyTimesWindow, dayCovered } from "@/lib/move-request";
import type { Availability } from "@/lib/schedule-draft";
import type { BusyInterval } from "@/types/busy-times";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

/** The months the request dialog needs: the one showing, and the picked day's. */
export interface CalendarMonths {
  shown: DateTime;
  picked: DateTime;
}

export interface CoachBusyTimes {
  /** Across both months, on days whose busy times are fully known. */
  busy: BusyInterval[];
  /** For the picked day's month. */
  availability: Availability;
  coveredTo: Option<DateTime>;
}

function knownBusy(read: BusyTimesState, zone: string): BusyInterval[] {
  if (read.kind !== "loaded") return [];
  const { busy, to } = read.times;
  return busy.filter(({ start }) => dayCovered(start.setZone(zone), Some(to)));
}

/** Two reads can hold the same stretch. */
function unique(busy: BusyInterval[]): BusyInterval[] {
  return [...new Map(busy.map((b) => [`${b.start.toMillis()}-${b.end.toMillis()}`, b])).values()];
}

/** `months` is None while the dialog is closed, when nothing is read. */
export function useCoachBusyTimes(
  sessionId: Id,
  months: Option<CalendarMonths>,
  now: DateTime,
  zone: string
): CoachBusyTimes {
  const pickedWindow = months.some ? busyTimesWindow(months.val.picked, now) : None;
  const shown = useBusyTimes(sessionId, months.some ? busyTimesWindow(months.val.shown, now) : None);
  const picked = useBusyTimes(sessionId, pickedWindow);
  return {
    busy: unique([...knownBusy(shown, zone), ...knownBusy(picked, zone)]),
    availability: { kind: pickedWindow.some ? picked.kind : "loaded" },
    coveredTo: picked.kind === "loaded" ? Some(picked.times.to) : None,
  };
}
