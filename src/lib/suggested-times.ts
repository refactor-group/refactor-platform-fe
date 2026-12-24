import type { DateTime } from "ts-luxon";
import { type PersonCalendar, busyToAvoid } from "@/lib/person-calendar";
import { type BusySession, type SuggestTimesInput, suggestTimes } from "@/lib/scheduling";

interface SuggestedTimesInput extends Omit<SuggestTimesInput, "busy"> {
  /** The viewer's own sessions. */
  own: BusySession[];
  /** The other person's. */
  calendar: PersonCalendar;
}

/** The few starts to offer on `day` that suit both people; none while the other person's calendar is being read. */
export function suggestedTimes({ own, calendar, ...input }: SuggestedTimesInput): DateTime[] {
  const theirs = busyToAvoid(calendar, input.day);
  return theirs.some ? suggestTimes({ ...input, busy: [...own, ...theirs.val] }) : [];
}
