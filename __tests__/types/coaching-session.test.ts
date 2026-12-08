import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { serializeCoachingSession, transformCoachingSession } from "@/types/coaching-session";

const rawWire = {
  id: "s1",
  coaching_relationship_id: "r1",
  date: "2026-11-20T15:00:00",
  duration_minutes: 60,
  created_at: "2026-11-01T12:00:00Z",
  updated_at: "2026-11-02T09:30:00Z",
  title: null,
};

describe("transformCoachingSession — viewer_last_viewed_at", () => {
  it("parses an RFC 3339 instant as Some", () => {
    const s = transformCoachingSession({ ...rawWire, viewer_last_viewed_at: "2026-11-12T15:04:05+00:00" });
    expect(s.viewer_last_viewed_at.some && s.viewer_last_viewed_at.val.toMillis()).toBe(
      DateTime.fromISO("2026-11-12T15:04:05Z").toMillis()
    );
  });

  it("parses the backend's microsecond UTC format as Some", () => {
    const s = transformCoachingSession({ ...rawWire, viewer_last_viewed_at: "2026-12-03T18:49:50.967439Z" });
    expect(s.viewer_last_viewed_at.some && s.viewer_last_viewed_at.val.toMillis()).toBe(
      DateTime.fromISO("2026-12-03T18:49:50.967Z").toMillis()
    );
  });

  it("is None when null", () => {
    expect(transformCoachingSession({ ...rawWire, viewer_last_viewed_at: null }).viewer_last_viewed_at.none).toBe(true);
  });

  it("is None when missing", () => {
    expect(transformCoachingSession(rawWire).viewer_last_viewed_at.none).toBe(true);
  });

  it("is None when not a date", () => {
    expect(transformCoachingSession({ ...rawWire, viewer_last_viewed_at: "not a date" }).viewer_last_viewed_at.none).toBe(
      true
    );
  });
});

describe("serializeCoachingSession — viewer_last_viewed_at is read-only", () => {
  it("never includes viewer_last_viewed_at on the wire", () => {
    const read = transformCoachingSession({ ...rawWire, viewer_last_viewed_at: "2026-11-12T15:04:05+00:00" });
    expect(read.viewer_last_viewed_at.some).toBe(true);
    expect("viewer_last_viewed_at" in serializeCoachingSession(read)).toBe(false);
  });
});
