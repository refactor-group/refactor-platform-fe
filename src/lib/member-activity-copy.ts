import { DateTime, Duration } from "ts-luxon";
import { countOf, type Id } from "@/types/general";
import type { MemberActivity } from "@/types/member-activity";
import type { User } from "@/types/user";
import { None, Some, type Option } from "@/types/option";
import { calendarDaysUntil } from "@/lib/scheduling-copy";
import { shortDateWithYear, timeOfDay } from "@/lib/session-window";
import { zoneCity } from "@/lib/timezone-names";

/** Activity is written about once a minute, so "now" allows a few. */
const ACTIVE_NOW_WITHIN = Duration.fromObject({ minutes: 5 });

export type ActivitySummary =
  | { kind: "neverLoggedIn" }
  | { kind: "notSeen"; lastLogin: Option<string> }
  | { kind: "activeNow"; lastLogin: Option<string> }
  | { kind: "lastActive"; when: string; lastLogin: Option<string> };

// `now` ticks once a minute, so fresher data can be slightly ahead of it.
const ago = (at: DateTime, now: DateTime): string =>
  now.diff(at).as("minutes") < 1 ? "just now" : (at.toRelative({ base: now }) ?? "");

/** Times are bare ("3 hours ago"). An invite not yet accepted means they have never logged in, whatever was recorded. */
export function summarizeActivity(
  activity: Option<MemberActivity>,
  invitePending: boolean,
  now: DateTime
): ActivitySummary {
  if (invitePending) return { kind: "neverLoggedIn" };
  if (activity.none) return { kind: "notSeen", lastLogin: None };
  const { last_active_at: active, last_login_at: login } = activity.val;
  const lastLogin = login.some ? Some(ago(login.val, now)) : None;
  if (active.none) return { kind: "notSeen", lastLogin };
  if (now.diff(active.val) <= ACTIVE_NOW_WITHIN) return { kind: "activeNow", lastLogin };
  return { kind: "lastActive", when: ago(active.val, now), lastLogin };
}

export function memberActivitySummary(
  user: User,
  activityByUser: Map<Id, MemberActivity>,
  now: DateTime
): ActivitySummary {
  const recorded = activityByUser.get(user.id);
  const unaccepted = user.invite_status === "pending" || user.invite_status === "expired";
  return summarizeActivity(recorded ? Some(recorded) : None, unaccepted, now);
}

export interface LastSeenInput {
  here: boolean;
  lastActiveAt: Option<DateTime>;
  now: DateTime;
}

/** "Here now", "12 minutes ago", "Yesterday", "Aug 3". */
export function lastSeenText({ here, lastActiveAt, now }: LastSeenInput): string {
  if (here) return "Here now";
  if (lastActiveAt.none) return "Not yet";
  const seen = lastActiveAt.val.setZone(now.zone);
  const since = now.diff(seen);
  if (since <= ACTIVE_NOW_WITHIN) return "Just now";
  const minutes = Math.floor(since.as("minutes"));
  if (minutes < 60) return `${countOf(minutes, "minute")} ago`;
  const hours = Math.floor(since.as("hours"));
  if (hours < 24) return `${countOf(hours, "hour")} ago`;
  if (calendarDaysUntil(seen, now) === -1) return "Yesterday";
  return shortDateWithYear(seen, now);
}

/** "2:18 PM · Chicago". */
export function localTimeText(zone: string, now: DateTime): string {
  return `${timeOfDay(now.setZone(zone))} · ${zoneCity(zone)}`;
}
