import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { createMockEnrichedSession } from "../../test-utils";
import { cardView } from "@/lib/week-grid/card";

const NOW = DateTime.fromISO("2026-08-18T18:45:00Z", { zone: "utc" });
const COACH = { viewerId: "coach-1", now: NOW, timezone: "America/Chicago" };

describe("editable", () => {
  it.each([
    ["is true before the start", "2026-08-19T15:00:00", true],
    ["is true while it runs", "2026-08-18T18:00:00", true],
    ["is false from the minute it ends", "2026-08-18T17:55:00", false],
    ["is false once it ended earlier today", "2026-08-18T15:00:00", false],
    ["is false on a later day", "2026-08-17T15:00:00", false],
  ])("%s", (_, date, editable) => {
    expect(cardView(createMockEnrichedSession({ date, duration_minutes: 50 }), COACH).editable).toBe(editable);
  });
});
