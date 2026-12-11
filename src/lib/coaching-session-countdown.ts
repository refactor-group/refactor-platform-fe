import { DateTime } from "ts-luxon";
import type { CoachingSession } from "@/types/coaching-session";
import { shortDate, timeOfDay } from "@/lib/session-window";
import { type Option, None, Some } from "@/types/option";

export type CountdownState =
  | { kind: "upcoming"; minutes: number }
  | { kind: "running"; minutesLeft: number; elapsed: number }
  | { kind: "over"; minutes: number }
  | { kind: "idle" };

type SessionTiming = Pick<CoachingSession, "date" | "duration_minutes">;

type SessionWindow = { start: DateTime; end: DateTime };

const UPCOMING_WINDOW_MINUTES = 15;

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
    };
  }
  if (arrivedAt < end) {
    return { kind: "over", minutes: Math.max(1, Math.floor(minutesBetween(end, now))) };
  }
  return { kind: "idle" };
}

export function countdownLabel(state: CountdownState): Option<string> {
  switch (state.kind) {
    case "upcoming":
      return Some(`Starts in ${state.minutes} min`);
    case "running":
      return Some(state.minutesLeft <= 1 ? "Under 1 min left" : `${state.minutesLeft} min left`);
    case "over":
      return Some(`${state.minutes} min over`);
    case "idle":
      return None;
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled countdown state: ${JSON.stringify(unhandled)}`);
    }
  }
}

enum SessionPhase {
  Upcoming,
  Underway,
  Held,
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
  if (state.kind === "running" || state.kind === "over") return SessionPhase.Underway;
  const sessionSpan = sessionWindow(session);
  if (sessionSpan.none) return startOnlyPhase(start, now);
  if (now < sessionSpan.val.start) return SessionPhase.Upcoming;
  return now < sessionSpan.val.end ? SessionPhase.Underway : SessionPhase.Held;
}

function startIn(session: SessionTiming, zone: string): Option<DateTime> {
  const start = DateTime.fromISO(session.date, { zone: "utc" });
  return start.isValid ? Some(start.setZone(zone)) : None;
}

function dateAndTime(start: DateTime, now: DateTime): string {
  const date = start.hasSame(now, "year") ? shortDate(start) : start.toFormat("LLL d, yyyy");
  return `${date} at ${timeOfDay(start)}`;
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
