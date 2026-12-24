import { DateTime } from "ts-luxon";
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

/** Two reads can hold the same stretch, or cut one short where a month ends. */
function joined(intervals: BusyInterval[]): BusyInterval[] {
  const result: BusyInterval[] = [];
  for (const next of [...intervals].sort((a, b) => a.start.toMillis() - b.start.toMillis())) {
    const last = result.at(-1);
    if (last && next.start <= last.end) result[result.length - 1] = { ...last, end: DateTime.max(last.end, next.end) };
    else result.push(next);
  }
  return result;
}

export function unnamedBusy(personId: Id, intervals: BusyInterval[], timezone: string): BusySession[] {
  return joined(intervals).map(({ start, end }) => ({
    id: `${personId}:${start.toMillis()}-${end.toMillis()}`,
    personName: None,
    start: start.setZone(timezone),
    end: end.setZone(timezone),
  }));
}

/** What's left of `block` before and after `session`. */
function outside(block: BusySession, session: BusySession): BusySession[] {
  if (session.end <= block.start || session.start >= block.end) return [block];
  return [
    ...(block.start < session.start ? [{ ...block, id: `${block.id}:before`, end: session.start }] : []),
    ...(session.end < block.end ? [{ ...block, id: `${block.id}:after`, start: session.end }] : []),
  ];
}

const without = (blocks: BusySession[], taken: BusySession[]): BusySession[] =>
  taken.reduce((left, session) => left.flatMap((block) => outside(block, session)), blocks);

/** Without the time of `sessions`, which the person is in. The backend joins sessions that touch, so only part of a block may go. */
export function withoutSessions(calendar: PersonCalendar, sessions: BusySession[]): PersonCalendar {
  return { ...calendar, busy: without(calendar.busy, sessions) };
}

/** The parts of `session` its person has free once it moves away, by their calendar read without it. */
export function freedBy(session: BusySession, calendarWithout: PersonCalendar): BusySession[] {
  return calendarWithout.calendarOn(session.start).kind === "known" ? without([session], calendarWithout.busy) : [];
}

/** The person's times to suggest around on `day`, as far as they're known; None while they're still being read. */
export function busyToAvoid({ busy, calendarOn }: PersonCalendar, day: DateTime): Option<BusySession[]> {
  return calendarOn(day).kind === "checking" ? None : Some(busy);
}
