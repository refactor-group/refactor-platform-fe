import type { DateTime } from "ts-luxon";
import { type BusySession, type Slot, overlapping } from "@/lib/scheduling";
import type { BusyInterval } from "@/types/busy-times";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

/** What's known of another person's calendar on a day; `notRead` when there's nobody to ask about. */
export type CalendarState =
  | { kind: "notRead" }
  | { kind: "checking" }
  | { kind: "failed" }
  /** Past what the backend covers. */
  | { kind: "unknown" }
  | { kind: "known" };

/** When another person is busy, without why. */
export interface PersonCalendar {
  /** Everything read so far; only a `known` day's is complete. */
  busy: BusySession[];
  calendarOn: (day: DateTime) => CalendarState;
}

/** How a time meets someone's busy times. */
export type PersonClash = "none" | "atStart" | "runsInto";

export function personClash(slot: Slot, busy: BusySession[]): PersonClash {
  const [first] = overlapping(slot, busy);
  if (!first) return "none";
  return first.start <= slot.start ? "atStart" : "runsInto";
}

/** Once each: two reads can hold the same stretch. */
export function unnamedBusy(personId: Id, intervals: BusyInterval[], timezone: string): BusySession[] {
  const byId = new Map(
    intervals.map(({ start, end }): [Id, BusySession] => {
      const id = `${personId}:${start.toMillis()}-${end.toMillis()}`;
      return [id, { id, personName: None, start: start.setZone(timezone), end: end.setZone(timezone) }];
    })
  );
  return [...byId.values()];
}

/** The person's times to suggest around on `day`; None while they're still being read. */
export function busyToAvoid({ busy, calendarOn }: PersonCalendar, day: DateTime): Option<BusySession[]> {
  const state = calendarOn(day);
  switch (state.kind) {
    case "checking":
      return None;
    case "known":
      return Some(busy);
    case "notRead":
    case "failed":
    case "unknown":
      return Some([]);
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled calendar state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
