import type { DateTime } from "ts-luxon";
import { earliestRequestStart } from "@/lib/coaching-session-request";
import { dayEnd } from "@/lib/scheduling";
import { type Option, None, Some } from "@/types/option";

/** What the week grid's empty days open. */
export interface EmptyDayOffer {
  /** A day over by then has no time left to pick. */
  from: DateTime;
  onPick: (day: DateTime) => void;
}

/** `noticeHours` is set for someone who can only ask a coach. */
export function emptyDayOffer(
  onSchedule: (day: Option<DateTime>) => void,
  noticeHours: Option<number>,
  now: DateTime
): EmptyDayOffer {
  return {
    from: noticeHours.some ? earliestRequestStart(noticeHours.val, now) : now,
    onPick: (day) => onSchedule(Some(day)),
  };
}

export function scheduleOn(day: DateTime, offer: Option<EmptyDayOffer>): Option<() => void> {
  return offer.some && dayEnd(day) > offer.val.from ? Some(() => offer.val.onPick(day)) : None;
}
