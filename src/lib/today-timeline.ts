import type { DateTime } from "ts-luxon";
import type { MenuSession } from "@/components/ui/open-session/types";
import { minutesUntil, relativeStartText } from "@/lib/session-window";
import { nowLineIndex } from "@/lib/week-grid/week";
import { None, type Option, Some } from "@/types/option";

export enum TimelineStop {
  Done = "done",
  Live = "live",
  Upcoming = "upcoming",
}

export interface TimelineRow<T> {
  entry: T;
  stop: TimelineStop;
  /** "Live" on the session under way, "in 2 hr 25 min" on the next one only. */
  hint: Option<string>;
}

export interface TodayTimeline<T> {
  rows: TimelineRow<T>[];
  /** Where the now marker goes among the rows; None while a session is under way. */
  nowAt: Option<number>;
}

function stopOf(session: MenuSession, now: DateTime): TimelineStop {
  if (session.liveness === "live") return TimelineStop.Live;
  if (session.start > now) return TimelineStop.Upcoming;
  // Started but still Imminent ("soon") counts as under way.
  return session.liveness === "soon" ? TimelineStop.Live : TimelineStop.Done;
}

/** Today's entries, already in start order, as stops on a day timeline. */
export function todayTimeline<T extends { session: MenuSession }>(
  entries: T[],
  now: DateTime
): TodayTimeline<T> {
  const stops = entries.map((e) => stopOf(e.session, now));
  const next = stops.indexOf(TimelineStop.Upcoming);
  const rows = entries.map((entry, i) => ({
    entry,
    stop: stops[i],
    hint: hintOf(stops[i], i === next, entry.session, now),
  }));
  const live = stops.includes(TimelineStop.Live);
  return {
    rows,
    nowAt: live ? None : Some(nowLineIndex(entries, (e) => e.session.start, now)),
  };
}

function hintOf(stop: TimelineStop, isNext: boolean, session: MenuSession, now: DateTime): Option<string> {
  if (stop === TimelineStop.Live) return Some("Live");
  // At least a minute, so a not-yet-started session never reads "now".
  if (isNext) return Some(relativeStartText(Math.max(1, minutesUntil(session.start, now))));
  return None;
}
