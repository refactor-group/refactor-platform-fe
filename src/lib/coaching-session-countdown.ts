import { DateTime } from "ts-luxon";
import type { CoachingSession } from "@/types/coaching-session";
import { shortDateWithYear, timeOfDay } from "@/lib/session-window";
import { calendarDaysUntil, sameMeridiem } from "@/lib/scheduling-copy";
import { zoneLabel } from "@/lib/timezone-names";
import { countOf } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

export type CountdownState =
  | { kind: "upcoming"; minutes: number }
  | { kind: "running"; minutesLeft: number; elapsed: number; minutesIn: number }
  | { kind: "over"; minutes: number }
  // Frozen at the moment the call ended.
  | { kind: "endedEarly"; minutes: number; elapsed: number; endedAt: DateTime }
  | { kind: "endedOver"; minutes: number; endedAt: DateTime }
  | { kind: "held"; endedAt: DateTime }
  | { kind: "idle" };

export type SessionTiming = Pick<CoachingSession, "date" | "duration_minutes">;

type SessionWindow = { start: DateTime; end: DateTime };

const UPCOMING_WINDOW_MINUTES = 15;
const HELD_AFTER_CALL_MINUTES = 30;

function sessionWindow(session: SessionTiming): Option<SessionWindow> {
  const start = DateTime.fromISO(session.date, { zone: "utc" });
  const duration = session.duration_minutes;
  if (!start.isValid || !Number.isFinite(duration) || duration <= 0) return None;
  return Some({ start, end: start.plus({ minutes: duration }) });
}

const minutesBetween = (from: DateTime, to: DateTime): number => to.diff(from).as("minutes");

export function countdownState(
  session: SessionTiming,
  arrivedAt: DateTime,
  now: DateTime
): CountdownState {
  const sessionSpan = sessionWindow(session);
  if (sessionSpan.none) return { kind: "idle" };
  const { start, end } = sessionSpan.val;

  if (now < start.minus({ minutes: UPCOMING_WINDOW_MINUTES })) return { kind: "idle" };
  if (now < start) {
    return { kind: "upcoming", minutes: Math.max(1, Math.ceil(minutesBetween(now, start))) };
  }
  if (now < end) {
    return {
      kind: "running",
      minutesLeft: Math.ceil(minutesBetween(now, end)),
      elapsed: minutesBetween(start, now) / session.duration_minutes,
      minutesIn: Math.max(1, Math.floor(minutesBetween(start, now))),
    };
  }
  if (arrivedAt < end) {
    return { kind: "over", minutes: Math.max(1, Math.floor(minutesBetween(end, now))) };
  }
  return { kind: "idle" };
}

/**
 * The countdown once the call has ended: frozen at `callEndedAt`, then held. A call that
 * ended while no countdown ran (before the start) leaves the live countdown alone.
 */
export function countdownStateAfterCall(
  session: SessionTiming,
  arrivedAt: DateTime,
  callEndedAt: DateTime,
  now: DateTime
): CountdownState {
  const atCallEnd = countdownState(session, arrivedAt, callEndedAt);
  if (atCallEnd.kind !== "running" && atCallEnd.kind !== "over") {
    return countdownState(session, arrivedAt, now);
  }
  if (now >= callEndedAt.plus({ minutes: HELD_AFTER_CALL_MINUTES })) {
    return { kind: "held", endedAt: callEndedAt };
  }
  return atCallEnd.kind === "running"
    ? { kind: "endedEarly", minutes: atCallEnd.minutesLeft, elapsed: atCallEnd.elapsed, endedAt: callEndedAt }
    : { kind: "endedOver", minutes: atCallEnd.minutes, endedAt: callEndedAt };
}

function startIn(session: SessionTiming, zone: string): Option<DateTime> {
  const start = DateTime.fromISO(session.date, { zone: "utc" });
  return start.isValid ? Some(start.setZone(zone)) : None;
}

function dateAndTime(start: DateTime, now: DateTime): string {
  return `${shortDateWithYear(start, now)} at ${timeOfDay(start)}`;
}

export enum HeaderTone {
  Accent = "accent",
  Warning = "warning",
  Ink2 = "ink-2",
}

export interface HeaderStateLabel {
  text: string;
  tone: HeaderTone;
  live: boolean;
}

export interface HeaderStateInput {
  session: SessionTiming;
  state: CountdownState;
  now: DateTime;
  cancelled: boolean;
}

const quietLabel = (text: string): Option<HeaderStateLabel> => Some({ text, tone: HeaderTone.Ink2, live: false });

/** Its scheduled end has passed; false without a valid window. */
export function sessionHasEnded(session: SessionTiming, now: DateTime): boolean {
  const sessionSpan = sessionWindow(session);
  return sessionSpan.some && now >= sessionSpan.val.end;
}

/** Time gone in the first half, time left from halfway on. */
function runningMinutes({ elapsed, minutesIn, minutesLeft }: Extract<CountdownState, { kind: "running" }>): string {
  return elapsed < 0.5 ? `${minutesIn} min in` : `${minutesLeft} min left`;
}

/** The header's state pill; None while nothing is worth saying. */
export function headerStateLabel({ session, state, now, cancelled }: HeaderStateInput): Option<HeaderStateLabel> {
  if (cancelled) return quietLabel("Cancelled");
  switch (state.kind) {
    case "idle":
      return sessionHasEnded(session, now) ? quietLabel("Ended") : None;
    case "upcoming":
      return Some({ text: `Starts in ${state.minutes} min`, tone: HeaderTone.Accent, live: false });
    case "running":
      return Some({ text: `Live · ${runningMinutes(state)}`, tone: HeaderTone.Accent, live: true });
    case "over":
      return Some({ text: `Live · ${state.minutes} min over`, tone: HeaderTone.Warning, live: true });
    case "endedEarly":
    case "endedOver":
    case "held":
      return quietLabel("Ended");
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled countdown state: ${JSON.stringify(unhandled)}`);
    }
  }
}

/** "2:30 to 3:08 PM", keeping both meridiems when they or the days differ. */
export function timeRange(start: DateTime, end: DateTime): string {
  const shared = start.hasSame(end, "day") && sameMeridiem(start, end);
  return `${shared ? start.toFormat("h:mm") : timeOfDay(start)} to ${timeOfDay(end)}`;
}

function dayAndTime(start: DateTime, now: DateTime): string {
  const days = calendarDaysUntil(start, now);
  if (days === 0) return `Today at ${timeOfDay(start)}`;
  if (days === 1) return `Tomorrow at ${timeOfDay(start)}`;
  return dateAndTime(start, now);
}

export interface HeaderTimeInput extends HeaderStateInput {
  zone: string;
}

/** The header's time line, read in `zone`; None without a usable date. */
export function headerTimeText({ session, state, now, zone, cancelled }: HeaderTimeInput): Option<string> {
  const start = startIn(session, zone);
  if (start.none) return None;
  const localNow = now.setZone(zone);
  if (cancelled) return Some(dayAndTime(start.val, localNow));
  switch (state.kind) {
    case "running":
    case "over":
      return Some(`Until ${timeOfDay(start.val.plus({ minutes: session.duration_minutes }))}`);
    case "idle":
    case "upcoming":
    case "endedEarly":
    case "endedOver":
    case "held":
      return Some(dayAndTime(start.val, localNow));
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled countdown state: ${JSON.stringify(unhandled)}`);
    }
  }
}

/** When the call ended, for the states that remember it. */
export function callEndedAt(state: CountdownState): Option<DateTime> {
  switch (state.kind) {
    case "endedEarly":
    case "endedOver":
    case "held":
      return Some(state.endedAt);
    case "idle":
    case "upcoming":
    case "running":
    case "over":
      return None;
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled countdown state: ${JSON.stringify(unhandled)}`);
    }
  }
}

export interface SessionTimeInfoInput {
  session: SessionTiming;
  now: DateTime;
  zone: string;
  state: CountdownState;
  cancelled: boolean;
}

/** "12 minutes over", "15 minutes early" or "on time", by whole minutes. */
function endedHow(callEnd: DateTime, scheduledEnd: DateTime): string {
  const over = Math.floor(minutesBetween(scheduledEnd, callEnd));
  if (over > 0) return `${countOf(over, "minute")} over`;
  const early = Math.floor(minutesBetween(callEnd, scheduledEnd));
  return early > 0 ? `${countOf(early, "minute")} early` : "on time";
}

export function timesShownIn(zone: string): string {
  return `Times are shown in ${zoneLabel(zone)}.`;
}

/**
 * "Tuesday, Aug 18, 2:30 to 3:15 PM, 45 minutes."; once ended, "This session was held on
 * Tuesday, Aug 18, 2:30 to 3:15 PM. It was set for 45 minutes and ended 5 minutes over."
 */
export function sessionTimeInfo({ session, now, zone, state, cancelled }: SessionTimeInfoInput): Option<string> {
  const sessionSpan = sessionWindow(session);
  if (sessionSpan.none) return None;
  const start = sessionSpan.val.start.setZone(zone);
  const end = sessionSpan.val.end.setZone(zone);
  const when = `${start.toFormat("cccc")}, ${shortDateWithYear(start, now.setZone(zone))}, ${timeRange(start, end)}`;
  const length = countOf(session.duration_minutes, "minute");
  const callEnd = callEndedAt(state);
  const ended = callEnd.some || (state.kind === "idle" && sessionHasEnded(session, now));
  if (cancelled || !ended) return Some(`${when}, ${length}.`);
  const held = `This session was held on ${when}. It was set for ${length}`;
  const how = callEnd.some ? ` and ended ${endedHow(callEnd.val, sessionSpan.val.end)}` : "";
  return Some(`${held}${how}.`);
}
