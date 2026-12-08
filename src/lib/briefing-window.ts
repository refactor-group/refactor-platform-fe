import type { DateTime } from "ts-luxon";
import { CURRENT_WEEK, weekOf } from "@/lib/week-grid/week";

/** The end of the briefing's look-ahead: the end of this week's Sunday, or the end of tomorrow when that is later (on Sunday). */
export function lookaheadEnd(now: DateTime, timezone: string): DateTime {
  const sunday = weekOf(CURRENT_WEEK, now, timezone).days[6].endOf("day");
  const tomorrow = now.setZone(timezone).plus({ days: 1 }).endOf("day");
  return tomorrow > sunday ? tomorrow : sunday;
}

export enum TaskWindow {
  Today = "today",
  ThisWeek = "this_week",
}

export interface WindowRange {
  start: DateTime;
  end: DateTime;
}

export function windowRange(window: TaskWindow, now: DateTime, timezone: string): WindowRange {
  const local = now.setZone(timezone);
  switch (window) {
    case TaskWindow.Today:
      return { start: local, end: local.endOf("day") };
    case TaskWindow.ThisWeek:
      return { start: local.plus({ days: 1 }).startOf("day"), end: lookaheadEnd(now, timezone) };
    default: {
      const _exhaustive: never = window;
      throw new Error(`Unhandled task window: ${_exhaustive}`);
    }
  }
}
