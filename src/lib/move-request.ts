import type { DateTime } from "ts-luxon";
import { timeOfDay, weekdayDate } from "@/lib/session-window";
import { formatWeekdayDate } from "@/lib/utils/date";
import { countOf } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

/** Whether the person being coached can ask to move a session. */
export type MoveRequestAvailability =
  | { kind: "hidden" }
  | { kind: "open" }
  | { kind: "tooLate"; startsIn: string; noticeHours: number };

export interface MoveRequestInput {
  start: DateTime;
  now: DateTime;
  /** How long before the start a request must be made; None when it isn't known. */
  noticeHours: Option<number>;
  canSchedule: boolean;
  schedulingOpen: boolean;
  hasStarted: boolean;
  isCancelled: boolean;
}

export const MOVE_REQUEST_TITLE = "Request a new time";
export const MOVE_REQUEST_NOTE_LIMIT = 500;

const MINUTES_PER_HOUR = 60;

function startsInText(start: DateTime, now: DateTime): string {
  const minutes = Math.max(1, Math.floor(start.diff(now, "minutes").minutes));
  return minutes < MINUTES_PER_HOUR
    ? countOf(minutes, "minute")
    : countOf(Math.floor(minutes / MINUTES_PER_HOUR), "hour");
}

export function moveRequestAvailability(input: MoveRequestInput): MoveRequestAvailability {
  const { start, now, noticeHours, canSchedule, schedulingOpen, hasStarted, isCancelled } = input;
  if (canSchedule || !schedulingOpen || hasStarted || isCancelled || noticeHours.none) return { kind: "hidden" };
  if (start >= now.plus({ hours: noticeHours.val })) return { kind: "open" };
  return { kind: "tooLate", startsIn: startsInText(start, now), noticeHours: noticeHours.val };
}

export function moveRequestTooLateText({
  startsIn,
  noticeHours,
}: Extract<MoveRequestAvailability, { kind: "tooLate" }>): string {
  return `Available until ${countOf(noticeHours, "hour")} before the session starts. This session starts in ${startsIn}.`;
}

// ─── The request dialog ──────────────────────────────────────────────

/** "Thu, Aug 20 at 2:00 PM". */
function dateAtTime(start: DateTime): string {
  return `${weekdayDate(start)} at ${timeOfDay(start)}`;
}

/** "Now Thu, Aug 20 at 2:00 PM, 60 minutes". */
export function currentTimeLine(start: DateTime, minutes: number): string {
  return `Now ${dateAtTime(start)}, ${countOf(minutes, "minute")}`;
}

export function coachBusyHeading(coachFirstName: string, day: DateTime): string {
  return `${coachFirstName}'s busy times on ${formatWeekdayDate(day)}`;
}

/** Never "free": only sessions booked in this app are known. */
export function coachNothingBookedLine(coachFirstName: string, day: DateTime): string {
  return `Nothing booked for ${coachFirstName} on ${formatWeekdayDate(day)}.`;
}

/** Why the picked time can't be asked for. */
export function moveRequestHint(picked: Option<DateTime>, current: DateTime, now: DateTime): Option<string> {
  if (picked.none) return Some("Pick a date and time.");
  if (picked.val.toMillis() === current.toMillis()) return Some("That's the current time. Pick a new one.");
  if (picked.val <= now) return Some("That time has passed. Pick a later one.");
  return None;
}

export function trimmedNote(note: string): Option<string> {
  const text = note.trim();
  return text ? Some(text) : None;
}

// ─── While a request is open ─────────────────────────────────────────

/** "James asked to move this to Thu, Aug 20 at 3:00 PM"; `asker` is "You" for the requester. */
export function askedToMoveLine(asker: string, requested: DateTime): string {
  return `${asker} asked to move this to ${dateAtTime(requested)}`;
}
