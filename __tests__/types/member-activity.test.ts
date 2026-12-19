import { describe, expect, it } from "vitest";
import { parseMemberActivity } from "@/types/member-activity";

describe("parseMemberActivity", () => {
  it("reads both times", () => {
    const parsed = parseMemberActivity({
      user_id: "u1",
      last_login_at: "2026-12-18T21:55:18.454144Z",
      last_active_at: "2026-12-18T21:58:51.385718-06:00",
    });
    expect(parsed.some && parsed.val.last_login_at.some && parsed.val.last_login_at.val.toISO()).toBe(
      "2026-12-18T21:55:18.454Z"
    );
    expect(parsed.some && parsed.val.last_active_at.some).toBe(true);
  });

  it("treats null or unreadable times as absent", () => {
    const parsed = parseMemberActivity({ user_id: "u1", last_login_at: null, last_active_at: "nope" });
    expect(parsed.some && parsed.val.last_login_at.none && parsed.val.last_active_at.none).toBe(true);
  });

  it("rejects an entry without a user id", () => {
    expect(parseMemberActivity({ last_login_at: null }).none).toBe(true);
    expect(parseMemberActivity(null).none).toBe(true);
  });
});
