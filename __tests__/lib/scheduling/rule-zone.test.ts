import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { followingPayload, seriesRepeatFrom, storedEndOf } from "@/lib/move-draft";
import { createsCount, lastSessionOf } from "@/lib/new-session-dialog-model";
import { repeatConvertible, ruleZoneError, seriesPayload } from "@/lib/schedule-draft";
import type { RepeatChoice } from "@/lib/scheduling";
import { parseCoachingSessionSeriesWithSessions, weekdaysIn } from "@/types/coaching-session-series";
import { None, Some } from "@/types/option";
import { createMockSession } from "../../test-utils";
import { Frequency, type RecurrenceEnd, WEEKDAYS_ORDERED, Weekday, untilDateToUtcDateTime } from "@/types/recurrence";

const TOKYO = "Asia/Tokyo";
const CHICAGO = "America/Chicago";
const LISBON = "Europe/Lisbon";
const LOS_ANGELES = "America/Los_Angeles";

const inZone = (iso: string, zone: string) => DateTime.fromISO(iso, { zone });
const { Mon, Tue, Wed, Thu, Fri, Sat, Sun } = Weekday;

// Wednesday 9:00 AM in Tokyo is Tuesday 6:00 PM in Chicago.
const TOKYO_WED = inZone("2026-12-16T09:00", TOKYO);
const TOKYO_MON = inZone("2026-12-14T09:00", TOKYO);
const TOKYO_TUE = inZone("2026-12-15T09:00", TOKYO);
// Tuesday 1:00 AM in Lisbon is Monday 7:00 PM in Chicago.
const LISBON_TUE = inZone("2026-12-15T01:00", LISBON);
// Tuesday 8:30 PM in Chicago is Wednesday 2:30 AM in Lisbon.
const CHICAGO_TUE = inZone("2026-08-18T20:30", CHICAGO);

describe("weekdaysIn", () => {
  it("names a Tokyo morning's day as the evening before in Chicago", () => {
    expect(weekdaysIn([Wed], TOKYO_WED, TOKYO, CHICAGO)).toEqual([Tue]);
  });

  it("returns the shifted days in Monday-to-Sunday order", () => {
    expect(weekdaysIn([Mon, Wed, Fri], TOKYO_MON, TOKYO, CHICAGO)).toEqual([Tue, Thu, Sun]);
  });

  it("names a Chicago evening's day as the next morning in Lisbon", () => {
    expect(weekdaysIn([Tue], CHICAGO_TUE, CHICAGO, LISBON)).toEqual([Wed]);
  });

  it("returns the days given when both zones are the same", () => {
    expect(weekdaysIn([Mon, Wed], TOKYO_MON, TOKYO, TOKYO)).toEqual([Mon, Wed]);
  });

  it("returns the days given when a zone can't be resolved", () => {
    expect(weekdaysIn([Mon, Wed], TOKYO_MON, TOKYO, "Nowhere/Missing")).toEqual([Mon, Wed]);
    expect(weekdaysIn([Mon, Wed], TOKYO_MON, "Nowhere/Missing", CHICAGO)).toEqual([Mon, Wed]);
  });

  it.each(WEEKDAYS_ORDERED)("round-trips %s", (day) => {
    expect(weekdaysIn(weekdaysIn([day], CHICAGO_TUE, CHICAGO, LISBON), CHICAGO_TUE, LISBON, CHICAGO)).toEqual([day]);
  });
});

describe("seriesPayload under an override", () => {
  it("sends the days as they fall in the rule's zone", () => {
    const payload = seriesPayload({
      relationshipId: "rel-s",
      start: TOKYO_WED,
      minutes: 50,
      frequency: Frequency.Weekly,
      interval: 1,
      byWeekdays: [Wed],
      end: { kind: "count", count: 8 },
      timezone: TOKYO,
      ruleZone: CHICAGO,
    });
    expect(payload.start_at).toBe("2026-12-16T00:00:00");
    expect(payload.recurrence.by_weekdays).toEqual([Weekday.Tue]);
  });

  it("writes the end date as the end of that day on screen", () => {
    const payload = seriesPayload({
      relationshipId: "rel-s",
      start: LISBON_TUE,
      minutes: 50,
      frequency: Frequency.Weekly,
      interval: 1,
      byWeekdays: [Tue],
      end: { kind: "until", until: "2026-12-21" },
      timezone: LISBON,
      ruleZone: CHICAGO,
    });
    expect(payload.recurrence.until).toBe(untilDateToUtcDateTime("2026-12-21", LISBON));
  });
});

describe("a series end date under an override", () => {
  // A daily series published from Chicago, ending January 15 there; that moment is January 16 in Lisbon.
  const stored = untilDateToUtcDateTime("2027-01-15", CHICAGO);
  const series = parseCoachingSessionSeriesWithSessions(
    {
      series: {
        id: "series-1",
        coaching_relationship_id: "rel-s",
        created_by_user_id: "me",
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        rule: {
          start_at: "2027-01-04T15:00:00",
          duration_minutes: 50,
          timezone: CHICAGO,
          recurrence: { frequency: Frequency.Daily, interval: 1, until: stored },
        },
      },
      sessions: [],
    },
    LISBON
  );
  const anchor = createMockSession({ id: "e-10", date: "2027-01-10T15:00:00" });
  const repeat = seriesRepeatFrom(series, anchor);
  const reschedule = (until: string) =>
    followingPayload({
      ...repeat,
      end: { kind: "until", until },
      sessionId: anchor.id,
      minutes: 50,
      start: inZone("2027-01-10T15:00", LISBON),
      timezone: LISBON,
      ruleZone: CHICAGO,
      storedEnd: storedEndOf(series.rule.recurrence),
    });

  it("reads as the day on screen", () => {
    expect(repeat.end).toEqual({ kind: "until", until: "2027-01-16" });
  });

  it("is resent exactly as stored when kept", () => {
    expect(reschedule("2027-01-16").recurrence.until).toBe(stored);
  });

  it("is written as the day on screen when changed", () => {
    expect(reschedule("2027-01-20").recurrence.until).toBe(untilDateToUtcDateTime("2027-01-20", LISBON));
  });
});

describe("seriesPayload without an override", () => {
  const chicago = (iso: string) => inZone(iso, CHICAGO);
  const count = (n: number): RecurrenceEnd => ({ kind: "count", count: n });
  const until = (date: string): RecurrenceEnd => ({ kind: "until", until: date });

  // Each `before` is what the function returned for this input before it took a rule zone.
  const RULES = [
    {
      name: "weekly, one day",
      rule: { frequency: Frequency.Weekly, interval: 1, byWeekdays: [Wed], start: chicago("2026-12-16T09:00"), end: count(8) },
      before: {
        start_at: "2026-12-16T15:00:00",
        recurrence: { frequency: "weekly", by_weekdays: ["Wed"], count: 8 },
      },
    },
    {
      name: "weekly, three days late in the evening",
      rule: { frequency: Frequency.Weekly, interval: 1, byWeekdays: [Fri, Mon, Wed], start: chicago("2026-12-14T20:30"), end: until("2027-02-12") },
      before: {
        start_at: "2026-12-15T02:30:00",
        recurrence: { frequency: "weekly", by_weekdays: ["Mon", "Wed", "Fri"], until: "2027-02-13T05:59:59" },
      },
    },
    {
      name: "biweekly, one day",
      rule: { frequency: Frequency.Biweekly, interval: 1, byWeekdays: [Tue], start: chicago("2026-08-18T14:30"), end: count(6) },
      before: {
        start_at: "2026-08-18T19:30:00",
        recurrence: { frequency: "biweekly", by_weekdays: ["Tue"], count: 6 },
      },
    },
    {
      name: "biweekly, two days across the week's end",
      rule: { frequency: Frequency.Biweekly, interval: 2, byWeekdays: [Mon, Sun], start: chicago("2026-12-14T23:15"), end: until("2027-06-30") },
      before: {
        start_at: "2026-12-15T05:15:00",
        recurrence: { frequency: "biweekly", interval: 2, by_weekdays: ["Mon", "Sun"], until: "2027-07-01T04:59:59" },
      },
    },
    {
      name: "monthly",
      rule: { frequency: Frequency.Monthly, interval: 1, byWeekdays: [Thu], start: chicago("2026-08-20T09:00"), end: until("2026-12-15") },
      before: {
        start_at: "2026-08-20T14:00:00",
        recurrence: { frequency: "monthly", until: "2026-12-16T05:59:59" },
      },
    },
    {
      name: "daily",
      rule: { frequency: Frequency.Daily, interval: 3, byWeekdays: [], start: chicago("2026-12-16T00:30"), end: count(10) },
      before: {
        start_at: "2026-12-16T06:30:00",
        recurrence: { frequency: "daily", interval: 3, count: 10 },
      },
    },
    {
      name: "every three weeks",
      rule: { frequency: Frequency.Weekly, interval: 3, byWeekdays: [Sat], start: chicago("2026-12-19T22:00"), end: count(4) },
      before: {
        start_at: "2026-12-20T04:00:00",
        recurrence: { frequency: "weekly", interval: 3, by_weekdays: ["Sat"], count: 4 },
      },
    },
  ];

  it.each(RULES)("is unchanged for $name", ({ rule, before }) => {
    expect(seriesPayload({ ...rule, relationshipId: "rel-s", minutes: 50, timezone: CHICAGO, ruleZone: CHICAGO })).toEqual({
      coaching_relationship_id: "rel-s",
      duration_minutes: 50,
      ...before,
    });
  });
});

describe("followingPayload", () => {
  const rule = {
    sessionId: "e-18",
    minutes: 50,
    frequency: Frequency.Weekly,
    interval: 1,
    byWeekdays: [Mon, Wed, Fri],
    end: { kind: "until", until: "2027-02-12" } as const,
  };

  it("sends the days as they fall in the rule's zone", () => {
    const payload = followingPayload({ ...rule, start: TOKYO_MON, timezone: TOKYO, ruleZone: CHICAGO, storedEnd: None });
    expect(payload.start_at).toBe("2026-12-14T00:00:00");
    expect(payload.recurrence.by_weekdays).toEqual([Tue, Thu, Sun]);
  });

  it("is unchanged without an override", () => {
    const start = inZone("2026-12-14T20:30", CHICAGO);
    // What the function returned for this input before it took a rule zone.
    expect(followingPayload({ ...rule, start, timezone: CHICAGO, ruleZone: CHICAGO, storedEnd: None })).toEqual({
      coaching_session_id: "e-18",
      start_at: "2026-12-15T02:30:00",
      duration_minutes: 50,
      recurrence: { frequency: "weekly", by_weekdays: ["Mon", "Wed", "Fri"], until: "2027-02-13T05:59:59" },
    });
  });
});

describe("repeatConvertible", () => {
  const zones = { displayZone: TOKYO, ruleZone: CHICAGO };
  const weekly = { frequency: Frequency.Weekly, interval: 1 };
  const biweekly = { frequency: Frequency.Biweekly, interval: 1 };

  it("converts any weekly rule", () => {
    expect(repeatConvertible({ ...weekly, byWeekdays: [Mon, Wed], start: TOKYO_MON, ...zones })).toBe(true);
  });

  it("converts a biweekly rule on one day", () => {
    expect(repeatConvertible({ ...biweekly, byWeekdays: [Wed], start: TOKYO_WED, ...zones })).toBe(true);
  });

  it("can't convert a biweekly rule when only some days cross the week's end", () => {
    expect(repeatConvertible({ ...biweekly, byWeekdays: [Mon, Wed], start: TOKYO_MON, ...zones })).toBe(false);
  });

  it("can't convert every two weeks when only some days cross the week's end", () => {
    expect(repeatConvertible({ ...weekly, interval: 2, byWeekdays: [Mon, Wed], start: TOKYO_MON, ...zones })).toBe(false);
  });

  it("converts a biweekly rule when no day crosses the week's end", () => {
    expect(repeatConvertible({ ...biweekly, byWeekdays: [Tue, Wed], start: TOKYO_TUE, ...zones })).toBe(true);
  });

  it("converts any rule when the zones are the same", () => {
    const same = { displayZone: TOKYO, ruleZone: TOKYO };
    expect(repeatConvertible({ ...biweekly, byWeekdays: [Mon, Wed], start: TOKYO_MON, ...same })).toBe(true);
    expect(repeatConvertible({ ...weekly, interval: 4, byWeekdays: [Mon, Sun], start: TOKYO_MON, ...same })).toBe(true);
  });

  it("converts monthly and daily rules", () => {
    expect(repeatConvertible({ frequency: Frequency.Monthly, interval: 2, byWeekdays: [Mon, Wed], start: TOKYO_MON, ...zones })).toBe(true);
    expect(repeatConvertible({ frequency: Frequency.Daily, interval: 3, byWeekdays: [], start: TOKYO_MON, ...zones })).toBe(true);
  });
});

describe("ruleZoneError", () => {
  const monthly = (start: DateTime, displayZone: string, ruleZone: string) =>
    ruleZoneError({ frequency: Frequency.Monthly, interval: 1, byWeekdays: [], start, displayZone, ruleZone });

  it("names the rule's zone when a monthly start is past the 28th there", () => {
    // 11:30 PM on the 28th in Los Angeles is 1:30 AM on the 29th in Chicago.
    expect(monthly(inZone("2026-08-28T23:30", LOS_ANGELES), LOS_ANGELES, CHICAGO)).toEqual(
      Some("Monthly sessions must start on or before the 28th in Chicago time.")
    );
  });

  it("allows a monthly start on the 28th in the rule's zone", () => {
    expect(monthly(inZone("2026-08-28T09:00", LOS_ANGELES), LOS_ANGELES, CHICAGO)).toEqual(None);
  });

  it("says nothing about a monthly start when the zones are the same", () => {
    expect(monthly(inZone("2026-08-28T09:00", CHICAGO), CHICAGO, CHICAGO)).toEqual(None);
    expect(monthly(inZone("2026-08-29T09:00", CHICAGO), CHICAGO, CHICAGO)).toEqual(None);
  });

  it("asks to switch zones for a repeat that can't be converted", () => {
    const rule = { frequency: Frequency.Biweekly, interval: 1, byWeekdays: [Mon, Wed], start: TOKYO_MON };
    expect(ruleZoneError({ ...rule, displayZone: TOKYO, ruleZone: CHICAGO })).toEqual(
      Some("Switch to Chicago time to set this repeat.")
    );
    expect(ruleZoneError({ ...rule, displayZone: TOKYO, ruleZone: TOKYO })).toEqual(None);
  });

  it("is None for a repeat that converts", () => {
    const rule = { frequency: Frequency.Weekly, interval: 1, byWeekdays: [Wed], start: TOKYO_WED };
    expect(ruleZoneError({ ...rule, displayZone: TOKYO, ruleZone: CHICAGO })).toEqual(None);
  });
});

describe("the occurrence walk with an end date on screen", () => {
  // Chicago profile, Lisbon display: Tuesdays 1:00 AM in Lisbon are Mondays 7:00 PM in Chicago.
  const ruleStart = LISBON_TUE.setZone(CHICAGO);
  const ruleDays = weekdaysIn([Tue], LISBON_TUE, LISBON, CHICAGO);
  const repeat = (date: string): RepeatChoice => ({
    kind: "repeat",
    frequency: Frequency.Weekly,
    interval: 1,
    end: { kind: "until", until: date },
  });
  const creates = (date: string) => createsCount(repeat(date), Some(ruleStart), ruleDays, LISBON);

  it("stops at the end date as the person sees it", () => {
    // December 15 and 22 in Lisbon; the second is still December 21 in Chicago.
    expect(creates("2026-12-21")).toBe(1);
    expect(creates("2026-12-22")).toBe(2);
    expect(creates("2026-12-28")).toBe(2);
  });
});

describe("the last session", () => {
  const ruleStart = TOKYO_WED.setZone(CHICAGO);
  const ruleDays = weekdaysIn([Wed], TOKYO_WED, TOKYO, CHICAGO);

  it("shows the last session's date in the display zone", () => {
    const repeat: RepeatChoice = { kind: "repeat", frequency: Frequency.Weekly, interval: 1, end: { kind: "count", count: 3 } };
    // Tuesday, December 29 in Chicago.
    expect(lastSessionOf(repeat, Some(ruleStart), ruleDays, TOKYO)).toEqual(Some("the last on Wed, Dec 30"));
  });
});
