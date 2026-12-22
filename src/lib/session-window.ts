import { DateTime } from "ts-luxon";
import type {
  DotKind,
  Liveness,
  MenuSession,
  MonthGroup,
} from "@/components/ui/open-session/types";
import type { Id } from "@/types/general";
import type { Option } from "@/types/option";
import { SessionUrgency } from "@/types/session-display";

export interface WindowInput {
  sessions: MenuSession[];
  today: Option<Id>;
  current: Option<Id>;
  now: DateTime;
}

export interface SessionWindow {
  list: MenuSession[];
  dots: MenuSession[];
}

const SIDE = 2;

export function livenessFromUrgency(urgency: SessionUrgency): Liveness {
  switch (urgency) {
    case SessionUrgency.Underway:
      return "live";
    case SessionUrgency.Imminent:
      return "soon";
    case SessionUrgency.Soon:
    case SessionUrgency.Later:
    case SessionUrgency.Past:
      return "none";
    default: {
      const _exhaustive: never = urgency;
      throw new Error(`Unhandled session urgency: ${_exhaustive}`);
    }
  }
}

function newestFirst(sessions: MenuSession[]): MenuSession[] {
  return [...sessions].sort((a, b) => b.start.toMillis() - a.start.toMillis());
}

function indexOf(sorted: MenuSession[], id: Option<Id>): number {
  return id.some ? sorted.findIndex((s) => s.id === id.val) : -1;
}

function newerThan(sorted: MenuSession[], index: number): MenuSession[] {
  return sorted.slice(Math.max(0, index - SIDE), index);
}

function olderThan(sorted: MenuSession[], index: number): MenuSession[] {
  return sorted.slice(index + 1, index + 1 + SIDE);
}

function aroundNow(sorted: MenuSession[], now: DateTime): MenuSession[] {
  const nowMs = now.toMillis();
  const upcoming = sorted.filter((s) => s.start.toMillis() >= nowMs);
  const past = sorted.filter((s) => s.start.toMillis() < nowMs);
  return [...upcoming.slice(-SIDE), ...past.slice(0, SIDE)];
}

function oldestFirst(sessions: MenuSession[]): MenuSession[] {
  return [...sessions].reverse();
}

export function sessionWindow(input: WindowInput): SessionWindow {
  const sorted = newestFirst(input.sessions);

  const todayIndex = indexOf(sorted, input.today);
  if (todayIndex >= 0) {
    const newer = newerThan(sorted, todayIndex);
    const older = olderThan(sorted, todayIndex);
    return {
      list: [...newer, ...older],
      dots: oldestFirst([...newer, sorted[todayIndex], ...older]),
    };
  }

  const currentIndex = indexOf(sorted, input.current);
  const window =
    currentIndex >= 0
      ? [
          ...newerThan(sorted, currentIndex),
          sorted[currentIndex],
          ...olderThan(sorted, currentIndex),
        ]
      : aroundNow(sorted, input.now);
  return { list: window, dots: oldestFirst(window) };
}

function matches(id: Option<Id>, session: MenuSession): boolean {
  return id.some && id.val === session.id;
}

export function dotKind(
  session: MenuSession,
  input: Pick<WindowInput, "today" | "current" | "now">
): DotKind {
  if (matches(input.current, session)) return "current";
  if (matches(input.today, session)) return "today";
  return session.start.toMillis() >= input.now.toMillis() ? "upcoming" : "past";
}

function sameMonth(a: DateTime, b: DateTime): boolean {
  return a.year === b.year && a.month === b.month;
}

export function monthGroups(
  dots: MenuSession[],
  anchor: DateTime
): MonthGroup[] {
  return dots.reduce<MonthGroup[]>((groups, session) => {
    const key = session.start.toFormat("yyyy-MM");
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.sessions.push(session);
      return groups;
    }
    groups.push({
      key,
      label: session.start.toFormat("LLL"),
      selected: sameMonth(session.start, anchor),
      sessions: [session],
    });
    return groups;
  }, []);
}

export function listDate(dt: DateTime): string {
  return dt.toFormat("ccc LLL d");
}

export function shortDate(dt: DateTime): string {
  return dt.toFormat("LLL d");
}

/** "Aug 25", with the year when it isn't `now`'s. */
export function shortDateWithYear(dt: DateTime, now: DateTime): string {
  return dt.hasSame(now, "year") ? shortDate(dt) : dt.toFormat("LLL d, yyyy");
}

/** A stored (UTC) session date in the user's timezone. */
export function sessionStartIn(date: string, timezone: string): DateTime {
  return DateTime.fromISO(date, { zone: "utc" }).setZone(timezone);
}

/** The series slot a session occupies, or its own start when the slot is unknown. */
export function seriesSlotStart(
  session: { date: string; ical_recurrence_id: Option<string> },
  timezone: string
): DateTime {
  const slot = session.ical_recurrence_id;
  return sessionStartIn(slot.some ? slot.val : session.date, timezone);
}

export function startedBy(start: DateTime, now: DateTime): boolean {
  return start.toMillis() <= now.toMillis();
}

export function sessionEndIn(
  session: { date: string; duration_minutes: number },
  timezone: string
): DateTime {
  return sessionStartIn(session.date, timezone).plus({ minutes: session.duration_minutes });
}

/** A local time as the stored naive UTC session date. */
export function toSessionDate(local: DateTime): string {
  return local.toUTC().toFormat("yyyy-MM-dd'T'HH:mm:ss");
}

/** An instant as the `/nearest` query's UTC timestamp. */
export function utcInstant(dt: DateTime): string {
  return dt.toUTC().toFormat("yyyy-MM-dd'T'HH:mm:ss'Z'");
}

export function timeOfDay(dt: DateTime): string {
  return dt.toFormat("h:mm a");
}

/** Whole minutes to `start`, rounded up so any time left counts as at least one. */
export function minutesUntil(start: DateTime, now: DateTime): number {
  return Math.ceil(start.diff(now, "minutes").minutes);
}

const MINUTES_PER_HOUR = 60;

/** "in 2 hr 25 min"; "now" from the start on, since Imminent covers its first minutes too. */
export function relativeStartText(minutes: number): string {
  if (minutes <= 0) return "now";
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  if (hours === 0) return `in ${rest} min`;
  return rest === 0 ? `in ${hours} hr` : `in ${hours} hr ${rest} min`;
}

/** "Fri, Aug 14". */
export function weekdayDate(dt: DateTime): string {
  return dt.toFormat("ccc, LLL d");
}

/** "Thursday". */
export function weekdayName(dt: DateTime): string {
  return dt.toFormat("cccc");
}

/** "Thu 10:00 AM". */
export function weekdayTime(dt: DateTime): string {
  return dt.toFormat("ccc h:mm a");
}
