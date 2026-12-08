import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DateTime, Settings } from "ts-luxon";
import { TaskWindow, lookaheadEnd, windowRange } from "@/lib/briefing-window";

const CHICAGO = "America/Chicago";
const TOKYO = "Asia/Tokyo";

function endOfDay(date: string, zone: string): DateTime {
  return DateTime.fromISO(date, { zone }).endOf("day");
}

function expectSameInstant(actual: DateTime, expected: DateTime) {
  expect(actual.toMillis()).toBe(expected.toMillis());
  expect(actual.zoneName).toBe(expected.zoneName);
}

describe("lookaheadEnd", () => {
  it.each([
    ["Thursday noon", "2026-11-19T12:00:00", "2026-11-22"],
    ["late Saturday", "2026-11-21T23:30:00", "2026-11-22"],
    ["Sunday morning", "2026-11-22T08:00:00", "2026-11-23"],
    ["Sunday's last minute", "2026-11-22T23:59:00", "2026-11-23"],
  ])("on %s (%s) it ends at the end of %s", (_, at, endDate) => {
    const now = DateTime.fromISO(at, { zone: CHICAGO });
    expectSameInstant(lookaheadEnd(now, CHICAGO), endOfDay(endDate, CHICAGO));
  });

  it("ends on the zone's Sunday in a week that leaves DST", () => {
    const now = DateTime.fromISO("2026-10-28T12:00:00", { zone: CHICAGO });
    const end = lookaheadEnd(now, CHICAGO);
    expectSameInstant(end, endOfDay("2026-11-01", CHICAGO));
    expect(end.toFormat("yyyy-MM-dd HH:mm")).toBe("2026-11-01 23:59");
  });

  describe("with the host on UTC", () => {
    let hostZone: typeof Settings.defaultZone;
    beforeEach(() => {
      hostZone = Settings.defaultZone;
      Settings.defaultZone = "utc";
    });
    afterEach(() => {
      Settings.defaultZone = hostZone;
    });

    it("uses the user's calendar when it is Sunday there but Saturday in UTC", () => {
      const now = DateTime.fromISO("2026-11-22T01:00:00", { zone: TOKYO }).toUTC();
      expect(now.weekday).toBe(6);
      expectSameInstant(lookaheadEnd(now, TOKYO), endOfDay("2026-11-23", TOKYO));
    });
  });
});

describe("windowRange", () => {
  const at = (iso: string, zone = CHICAGO) => DateTime.fromISO(iso, { zone });

  it("runs Today from now to the end of the day", () => {
    const now = at("2026-11-19T10:00:00");
    const range = windowRange(TaskWindow.Today, now, CHICAGO);
    expectSameInstant(range.start, now);
    expect(range.end.toFormat("yyyy-MM-dd HH:mm:ss.SSS")).toBe("2026-11-19 23:59:59.999");
  });

  it("runs ThisWeek on Thursday from Friday's start to Sunday's end", () => {
    const range = windowRange(TaskWindow.ThisWeek, at("2026-11-19T10:00:00"), CHICAGO);
    expectSameInstant(range.start, at("2026-11-20T00:00:00"));
    expectSameInstant(range.end, endOfDay("2026-11-22", CHICAGO));
  });

  it("runs ThisWeek on Sunday over Monday only", () => {
    const range = windowRange(TaskWindow.ThisWeek, at("2026-11-22T08:00:00"), CHICAGO);
    expectSameInstant(range.start, at("2026-11-23T00:00:00"));
    expectSameInstant(range.end, endOfDay("2026-11-23", CHICAGO));
  });

  it("bounds the days in the user's zone, not UTC's", () => {
    const now = at("2026-11-19T23:30:00Z", "utc");
    const today = windowRange(TaskWindow.Today, now, TOKYO);
    expectSameInstant(today.end, endOfDay("2026-11-20", TOKYO));
    expectSameInstant(windowRange(TaskWindow.ThisWeek, now, TOKYO).start, at("2026-11-21T00:00:00", TOKYO));
  });
});
