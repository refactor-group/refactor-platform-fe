import type { DateTime } from "ts-luxon";
import type { ShownCoachingSessionRequest } from "@/lib/coaching-session-request";
import { sessionStartIn } from "@/lib/session-window";
import type { GridCard } from "@/lib/week-grid/card";
import { type FilterPerson, isFilteredOut } from "@/lib/week-grid/filter";
import { type DayGroup, weekSubline } from "@/lib/week-grid/week";
import { type Option, None, Some } from "@/types/option";

/** A request for a session, shown where that session would be. */
export interface RequestCard {
  kind: "request";
  start: DateTime;
  dimmed: boolean;
  shown: ShownCoachingSessionRequest;
}

/** What a day holds. Only a session can be dragged, moved or counted. */
export type WeekItem = GridCard | RequestCard;

/** The viewer's own requests still waiting for an answer. */
export function requestCards(
  shown: ShownCoachingSessionRequest[],
  timezone: string,
  selected: Option<FilterPerson>
): RequestCard[] {
  return shown
    .filter(({ kind }) => kind === "waiting")
    .map((current) => ({
      kind: "request",
      start: sessionStartIn(current.request.requested_start, timezone),
      dimmed: isFilteredOut(current.request.coaching_relationship_id, selected),
      shown: current,
    }));
}

export const isSessionCard = (item: WeekItem): item is GridCard => item.kind === "session";

export function weekItemId(item: WeekItem): string {
  switch (item.kind) {
    case "session":
      return item.session.id;
    case "request":
      return item.shown.request.id;
    default: {
      const _exhaustive: never = item;
      throw new Error(`Unhandled week item: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export const hasVisibleItems = (days: DayGroup<WeekItem>[]): boolean =>
  days.some((d) => d.items.some((item) => !item.dimmed));

const visibleSessions = (days: DayGroup<WeekItem>[]): number =>
  days.flatMap((d) => d.items).filter((item) => isSessionCard(item) && !item.dimmed).length;

/** Counts sessions only. */
export function sublineFor(days: DayGroup<WeekItem>[], isCurrentWeek: boolean): string {
  const today = visibleSessions(days.filter((d) => d.isToday));
  return weekSubline(visibleSessions(days), isCurrentWeek ? Some(today) : None);
}
