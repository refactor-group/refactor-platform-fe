import { DateTime } from "ts-luxon";
import type { CoachingSession } from "@/types/coaching-session";
import { shortDate, timeOfDay } from "@/lib/session-window";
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
  | { kind: "held" }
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
  if (now >= callEndedAt.plus({ minutes: HELD_AFTER_CALL_MINUTES })) return { kind: "held" };
  return atCallEnd.kind === "running"
    ? { kind: "endedEarly", minutes: atCallEnd.minutesLeft, elapsed: atCallEnd.elapsed, endedAt: callEndedAt }
    : { kind: "endedOver", minutes: atCallEnd.minutes, endedAt: callEndedAt };
}

export function countdownLabel(state: CountdownState): Option<string> {
  switch (state.kind) {
    case "upcoming":
      return Some(`Starts in ${state.minutes} min`);
    case "running":
      return Some(state.minutesLeft <= 1 ? "Under 1 min left" : `${state.minutesLeft} min left`);
    case "over":
      return Some(`${state.minutes} min over`);
    case "endedEarly":
      return Some(`Ended ${state.minutes} min early`);
    case "endedOver":
      return Some(`Ended ${state.minutes} min over`);
    case "held":
    case "idle":
      return None;
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled countdown state: ${JSON.stringify(unhandled)}`);
    }
  }
}

enum SessionPhase {
  Upcoming = "upcoming",
  Underway = "underway",
  Held = "held",
}

function startOnlyPhase(start: DateTime, now: DateTime): SessionPhase {
  return now >= start ? SessionPhase.Held : SessionPhase.Upcoming;
}

function sessionPhase(
  session: SessionTiming,
  state: CountdownState,
  start: DateTime,
  now: DateTime
): SessionPhase {
  const showsCountdown = ["running", "over", "endedEarly", "endedOver"].includes(state.kind);
  if (showsCountdown) return SessionPhase.Underway;
  if (state.kind === "held") return SessionPhase.Held;
  const sessionSpan = sessionWindow(session);
  if (sessionSpan.none) return startOnlyPhase(start, now);
  if (now < sessionSpan.val.start) return SessionPhase.Upcoming;
  return now < sessionSpan.val.end ? SessionPhase.Underway : SessionPhase.Held;
}

function startIn(session: SessionTiming, zone: string): Option<DateTime> {
  const start = DateTime.fromISO(session.date, { zone: "utc" });
  return start.isValid ? Some(start.setZone(zone)) : None;
}

function dateText(start: DateTime, now: DateTime): string {
  return start.hasSame(now, "year") ? shortDate(start) : start.toFormat("LLL d, yyyy");
}

function dateAndTime(start: DateTime, now: DateTime): string {
  return `${dateText(start, now)} at ${timeOfDay(start)}`;
}

/** The session's date and time, as read in `zone`, with no prefix and no zone name; None without a usable date. */
export function sessionDateText(session: SessionTiming, now: DateTime, zone: string): Option<string> {
  const start = startIn(session, zone);
  return start.some ? Some(dateAndTime(start.val, now.setZone(zone))) : None;
}

function whenText(session: SessionTiming, state: CountdownState, start: DateTime, now: DateTime): string {
  const localNow = now.setZone(start.zone);
  const when = dateAndTime(start, localNow);
  const today = start.hasSame(localNow, "day");
  const phase = sessionPhase(session, state, start, now);
  switch (phase) {
    case SessionPhase.Upcoming:
      return today ? `Today, ${when}` : `Scheduled for ${when}`;
    case SessionPhase.Underway:
      return today ? `Today, ${when}` : when;
    case SessionPhase.Held:
      return `Held ${when}`;
    default: {
      const unhandled: never = phase;
      throw new Error(`Unhandled session phase: ${unhandled}`);
    }
  }
}

/** The session page's date and time, as read in `zone`, without any zone name; None without a usable date. */
export function sessionWhenText(
  session: SessionTiming,
  state: CountdownState,
  now: DateTime,
  zone: string
): Option<string> {
  const start = startIn(session, zone);
  return start.some ? Some(whenText(session, state, start.val, now)) : None;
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

/** The header's state pill; None while nothing is worth saying. */
export function headerStateLabel({ session, state, now, cancelled }: HeaderStateInput): Option<HeaderStateLabel> {
  if (cancelled) return quietLabel("Cancelled");
  switch (state.kind) {
    case "idle":
      return sessionHasEnded(session, now) ? quietLabel("Held") : None;
    case "upcoming":
      return Some({ text: `Starts in ${state.minutes} min`, tone: HeaderTone.Accent, live: false });
    case "running":
      return Some({ text: `Live · ${state.minutesIn} min in`, tone: HeaderTone.Accent, live: true });
    case "over":
      return Some({ text: `Live · ${state.minutes} min over`, tone: HeaderTone.Warning, live: true });
    case "endedEarly":
    case "endedOver":
      return quietLabel("Ended");
    case "held":
      return quietLabel("Held");
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled countdown state: ${JSON.stringify(unhandled)}`);
    }
  }
}

/** "2:30 to 3:08 PM", keeping both meridiems when they or the days differ. */
function timeRange(start: DateTime, end: DateTime): string {
  const shared = start.hasSame(end, "day") && sameMeridiem(start, end);
  return `${shared ? start.toFormat("h:mm") : timeOfDay(start)} to ${timeOfDay(end)}`;
}

function dayAndTime(start: DateTime, now: DateTime): string {
  const days = calendarDaysUntil(start, now);
  if (days === 0) return `Today at ${timeOfDay(start)}`;
  if (days === 1) return `Tomorrow at ${timeOfDay(start)}`;
  return dateAndTime(start, now);
}

function endedText(start: DateTime, endedAt: DateTime, now: DateTime): string {
  const day = calendarDaysUntil(start, now) === 0 ? "Today" : dateText(start, now);
  return `${day}, ${timeRange(start, endedAt.setZone(start.zone))}`;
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
    case "idle":
    case "upcoming":
    case "held":
      return Some(dayAndTime(start.val, localNow));
    case "running":
    case "over":
      return Some(`Until ${timeOfDay(start.val.plus({ minutes: session.duration_minutes }))}`);
    case "endedEarly":
    case "endedOver":
      return Some(endedText(start.val, state.endedAt, localNow));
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
}

/** "Tuesday, Aug 18, 2:30 to 3:15 PM, 45 minutes. Times are shown in Chicago time." */
export function sessionTimeInfo({ session, now, zone }: SessionTimeInfoInput): Option<string> {
  const sessionSpan = sessionWindow(session);
  if (sessionSpan.none) return None;
  const start = sessionSpan.val.start.setZone(zone);
  const end = sessionSpan.val.end.setZone(zone);
  const day = `${start.toFormat("cccc")}, ${dateText(start, now.setZone(zone))}`;
  const length = countOf(session.duration_minutes, "minute");
  return Some(`${day}, ${timeRange(start, end)}, ${length}. Times are shown in ${zoneLabel(zone)}.`);
}
