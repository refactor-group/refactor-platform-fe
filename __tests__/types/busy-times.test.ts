import { describe, expect, it } from "vitest";
import { parseBusyTimes } from "@/types/busy-times";

const RAW = {
  from: "2026-08-17T15:00:00",
  to: "2026-09-01T00:00:00-05:00",
  busy: [{ start: "2026-08-21T19:30:00", end: "2026-08-21T20:20:00Z" }],
};

describe("parseBusyTimes", () => {
  it("reads naive times as UTC and keeps offsets", () => {
    const parsed = parseBusyTimes(RAW);
    if (parsed.none) throw new Error("expected busy times");
    expect(parsed.val.from.toMillis()).toBe(Date.parse("2026-08-17T15:00:00Z"));
    expect(parsed.val.to.toMillis()).toBe(Date.parse("2026-09-01T05:00:00Z"));
    expect(parsed.val.busy.map((b) => [b.start.toMillis(), b.end.toMillis()])).toEqual([
      [Date.parse("2026-08-21T19:30:00Z"), Date.parse("2026-08-21T20:20:00Z")],
    ]);
  });

  it.each([
    ["null", null],
    ["no window", { busy: [] }],
    ["no list", { ...RAW, busy: null }],
    ["one unreadable interval", { ...RAW, busy: [...RAW.busy, { start: "soon", end: null }] }],
  ])("is None for %s", (_, raw) => {
    expect(parseBusyTimes(raw).none).toBe(true);
  });
});
