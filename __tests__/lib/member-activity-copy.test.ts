import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { memberActivitySummary, summarizeActivity } from "@/lib/member-activity-copy";
import { createMockUser } from "../test-utils";
import type { MemberActivity } from "@/types/member-activity";
import { None, Some } from "@/types/option";

const now = DateTime.fromISO("2026-12-19T15:00:00Z", { zone: "utc" });
const at = (iso: string) => Some(DateTime.fromISO(iso, { zone: "utc" }));
const activity = (active: string, login?: string): MemberActivity => ({
  user_id: "u1",
  last_active_at: at(active),
  last_login_at: login ? at(login) : None,
});

describe("summarizeActivity", () => {
  it("says never logged in while the invite is unaccepted, whatever was recorded", () => {
    expect(summarizeActivity(Some(activity("2026-12-19T14:59:00Z")), true, now)).toEqual({ kind: "neverLoggedIn" });
    expect(summarizeActivity(None, true, now)).toEqual({ kind: "neverLoggedIn" });
  });

  it("has nothing to say for an accepted member with no recorded activity", () => {
    expect(summarizeActivity(None, false, now)).toEqual({ kind: "notSeen", lastLogin: None });
    expect(
      summarizeActivity(Some({ user_id: "u1", last_active_at: None, last_login_at: None }), false, now)
    ).toEqual({ kind: "notSeen", lastLogin: None });
  });

  it("keeps a recorded login when no activity was recorded", () => {
    expect(
      summarizeActivity(Some({ user_id: "u1", last_active_at: None, last_login_at: at("2026-12-19T12:00:00Z") }), false, now)
    ).toEqual({ kind: "notSeen", lastLogin: Some("3 hours ago") });
  });

  it("is active now within five minutes", () => {
    expect(summarizeActivity(Some(activity("2026-12-19T14:55:00Z", "2026-12-17T15:00:00Z")), false, now)).toEqual({
      kind: "activeNow",
      lastLogin: Some("2 days ago"),
    });
  });

  it.each(["2026-12-19T14:59:30Z", "2026-12-19T15:00:40Z"])("says just now under a minute, or ahead of now (%s)", (login) => {
    expect(summarizeActivity(Some(activity("2026-12-19T15:00:00Z", login)), false, now)).toEqual({
      kind: "activeNow",
      lastLogin: Some("just now"),
    });
  });

  it("gives a bare how long ago past five minutes, with no login when none was recorded", () => {
    expect(summarizeActivity(Some(activity("2026-12-19T14:54:00Z")), false, now)).toEqual({
      kind: "lastActive",
      when: "6 minutes ago",
      lastLogin: None,
    });
  });
});

describe("memberActivitySummary", () => {
  const byUser = new Map([["u1", activity("2026-12-19T14:00:00Z")]]);

  it.each(["pending", "expired"] as const)("treats a %s invite as never logged in", (invite_status) => {
    expect(memberActivitySummary(createMockUser({ id: "u1", invite_status }), byUser, now)).toEqual({
      kind: "neverLoggedIn",
    });
  });

  it("uses the member's own entry, or none", () => {
    expect(memberActivitySummary(createMockUser({ id: "u1", invite_status: "active" }), byUser, now).kind).toBe("lastActive");
    expect(memberActivitySummary(createMockUser({ id: "u2", invite_status: null }), byUser, now)).toEqual({ kind: "notSeen", lastLogin: None });
  });
});
