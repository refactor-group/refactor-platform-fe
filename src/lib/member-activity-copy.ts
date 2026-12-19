import { DateTime, Duration } from "ts-luxon";
import type { Id } from "@/types/general";
import type { MemberActivity } from "@/types/member-activity";
import type { User } from "@/types/user";
import { None, Some, type Option } from "@/types/option";

/** Activity is written about once a minute, so "now" allows a few. */
export const ACTIVE_NOW_WITHIN = Duration.fromObject({ minutes: 5 });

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
