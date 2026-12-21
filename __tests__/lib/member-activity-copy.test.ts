import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { lastSeenText, localTimeText, memberActivitySummary, summarizeActivity } from "@/lib/member-activity-copy";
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

describe("lastSeenText", () => {
  const chicago = (iso: string) => DateTime.fromISO(iso, { zone: "America/Chicago" });
  // 9:00 AM Wednesday Aug 19 2026 in Chicago.
  const NOW = chicago("2026-08-19T09:00:00");
  const seen = (lastActiveAt: string, now = NOW) =>
    lastSeenText({ here: false, lastActiveAt: Some(chicago(lastActiveAt)), now });

  it("says Here now while here, whatever was recorded", () => {
    expect(lastSeenText({ here: true, lastActiveAt: None, now: NOW })).toBe("Here now");
    expect(lastSeenText({ here: true, lastActiveAt: Some(chicago("2026-08-01T09:00:00")), now: NOW })).toBe(
      "Here now"
    );
  });

  it("says Not yet without any activity", () => {
    expect(lastSeenText({ here: false, lastActiveAt: None, now: NOW })).toBe("Not yet");
  });

  it.each([
    ["exactly 5 minutes ago", "2026-08-19T08:55:00", "Just now"],
    ["a moment ago", "2026-08-19T08:59:30", "Just now"],
    ["slightly ahead of now", "2026-08-19T09:00:20", "Just now"],
    ["5 minutes 1 second ago", "2026-08-19T08:54:59", "5 minutes ago"],
    ["59 minutes ago", "2026-08-19T08:01:00", "59 minutes ago"],
    ["60 minutes ago", "2026-08-19T08:00:00", "1 hour ago"],
    ["2 hours 30 minutes ago", "2026-08-19T06:30:00", "2 hours ago"],
    ["23 hours 59 minutes ago", "2026-08-18T09:01:00", "23 hours ago"],
    ["24 hours ago, yesterday", "2026-08-18T09:00:00", "Yesterday"],
    ["yesterday just after midnight", "2026-08-18T00:01:00", "Yesterday"],
    ["two days back", "2026-08-17T23:59:00", "Aug 17"],
    ["another year", "2025-12-30T10:00:00", "Dec 30, 2025"],
  ])("reads %s", (_, iso, text) => {
    expect(seen(iso)).toBe(text);
  });

  it("counts yesterday across midnight in now's zone", () => {
    const lateNow = chicago("2026-08-19T23:30:00");
    expect(seen("2026-08-18T22:00:00", lateNow)).toBe("Yesterday");
    const utcSeen = Some(DateTime.fromISO("2026-08-18T04:30:00Z", { zone: "utc" }));
    // 11:30 PM Aug 17 in Chicago: two days back, though Aug 18 in UTC.
    expect(lastSeenText({ here: false, lastActiveAt: utcSeen, now: NOW })).toBe("Aug 17");
  });
});

describe("localTimeText", () => {
  it("reads the clock and city in the zone", () => {
    const now = DateTime.fromISO("2026-08-18T19:18:00Z", { zone: "utc" });
    expect(localTimeText("America/Chicago", now)).toBe("2:18 PM · Chicago");
    expect(localTimeText("Europe/Lisbon", now)).toBe("8:18 PM · Lisbon");
  });
});
