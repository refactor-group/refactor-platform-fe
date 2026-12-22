import { describe, expect, it } from "vitest";
import { parseRelationshipActivity } from "@/types/relationship-activity";

describe("parseRelationshipActivity", () => {
  it("parses a full payload", () => {
    const parsed = parseRelationshipActivity({
      user_id: "u1",
      last_active_at: "2026-12-18T21:58:51.385718Z",
    });
    expect(parsed.some && parsed.val.user_id).toBe("u1");
    expect(parsed.some && parsed.val.last_active_at.some && parsed.val.last_active_at.val.toISO()).toBe(
      "2026-12-18T21:58:51.385Z"
    );
  });

  it("reads a null time as None", () => {
    const parsed = parseRelationshipActivity({ user_id: "u1", last_active_at: null });
    expect(parsed.some && parsed.val.last_active_at.none).toBe(true);
  });

  it("reads an invalid time as None", () => {
    const parsed = parseRelationshipActivity({ user_id: "u1", last_active_at: "nope" });
    expect(parsed.some && parsed.val.last_active_at.none).toBe(true);
  });

  it("rejects a missing or non-string user id", () => {
    expect(parseRelationshipActivity({ last_active_at: null }).none).toBe(true);
    expect(parseRelationshipActivity({ user_id: 7, last_active_at: null }).none).toBe(true);
  });

  it("rejects a non-object", () => {
    expect(parseRelationshipActivity(null).none).toBe(true);
    expect(parseRelationshipActivity("u1").none).toBe(true);
  });
});
