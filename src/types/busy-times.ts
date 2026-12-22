import { DateTime } from "ts-luxon";
import { type Option, None, Some } from "@/types/option";

export interface DateWindow {
  from: DateTime;
  to: DateTime;
}

/** A stretch someone is taken, with nothing about why. */
export interface BusyInterval {
  start: DateTime;
  end: DateTime;
}

/** `from` and `to` are what the backend covered, which can be less than was asked for. */
export interface BusyTimes extends DateWindow {
  busy: BusyInterval[];
}

function parseInstant(raw: unknown): Option<DateTime> {
  if (typeof raw !== "string") return None;
  const at = DateTime.fromISO(raw, { zone: "utc" });
  return at.isValid ? Some(at) : None;
}

function parseInterval(raw: unknown): Option<BusyInterval> {
  const { start: rawStart, end: rawEnd } = (raw ?? {}) as Record<string, unknown>;
  const start = parseInstant(rawStart);
  const end = parseInstant(rawEnd);
  return start.some && end.some ? Some({ start: start.val, end: end.val }) : None;
}

/** None when any part is unreadable: a dropped interval would read as free. */
export function parseBusyTimes(raw: unknown): Option<BusyTimes> {
  const { from: rawFrom, to: rawTo, busy: rawBusy } = (raw ?? {}) as Record<string, unknown>;
  const from = parseInstant(rawFrom);
  const to = parseInstant(rawTo);
  if (from.none || to.none || !Array.isArray(rawBusy)) return None;
  const intervals = rawBusy.map(parseInterval);
  const busy = intervals.flatMap((interval) => (interval.some ? [interval.val] : []));
  return busy.length === intervals.length ? Some({ from: from.val, to: to.val, busy }) : None;
}
