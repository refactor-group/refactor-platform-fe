import { describe, it, expect } from "vitest";
import { DateTime } from "ts-luxon";
import { Some } from "@/types/option";
import { type WireInstant, compareWireInstants, parseWireInstant, wireInstantOf } from "@/types/wire-instant";

const w = (wire: string) => wire as WireInstant;
const sign = (a: string, b: string) => Math.sign(compareWireInstants(w(a), w(b)));

describe("compareWireInstants", () => {
  it("treats equal microseconds as equal", () => {
    expect(sign("2026-12-09T18:05:37.806964Z", "2026-12-09T18:05:37.806964Z")).toBe(0);
  });

  it("orders instants 1µs apart in the same millisecond", () => {
    expect(sign("2026-12-09T18:05:37.806964Z", "2026-12-09T18:05:37.806965Z")).toBe(-1);
    expect(sign("2026-12-09T18:05:37.806965Z", "2026-12-09T18:05:37.806964Z")).toBe(1);
  });

  it("compares across zones", () => {
    expect(sign("2026-12-09T13:05:37.806964-05:00", "2026-12-09T18:05:37.806964Z")).toBe(0);
    expect(sign("2026-12-09T19:05:37.806964+01:00", "2026-12-09T18:05:37.806965Z")).toBe(-1);
  });

  it("reads a missing or short fraction as trailing zeros", () => {
    expect(sign("2026-12-09T18:05:37Z", "2026-12-09T18:05:37.000000Z")).toBe(0);
    expect(sign("2026-12-09T18:05:37.8Z", "2026-12-09T18:05:37.800000Z")).toBe(0);
    expect(sign("2026-12-09T18:05:37Z", "2026-12-09T18:05:37.000001Z")).toBe(-1);
  });

  it("ignores digits past the microsecond", () => {
    expect(sign("2026-12-09T18:05:37.806964999Z", "2026-12-09T18:05:37.806964Z")).toBe(0);
  });
});

describe("parseWireInstant", () => {
  it("keeps the exact string", () => {
    expect(parseWireInstant("2026-12-09T18:05:37.806964Z")).toEqual(Some("2026-12-09T18:05:37.806964Z"));
  });

  it("rejects non-strings and non-RFC 3339 values", () => {
    [null, undefined, 42, "", "2026-12-09", "2026-13-09T18:05:37Z", "2026-12-09T18:05:37"].forEach((raw) =>
      expect(parseWireInstant(raw).none).toBe(true)
    );
  });
});

describe("wireInstantOf", () => {
  it("formats a DateTime as a UTC wire instant", () => {
    expect(wireInstantOf(DateTime.fromISO("2026-12-09T13:05:37.806-05:00"))).toBe("2026-12-09T18:05:37.806Z");
  });
});
