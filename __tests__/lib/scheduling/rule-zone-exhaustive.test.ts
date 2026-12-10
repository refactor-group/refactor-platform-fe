import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { repeatConvertible, rulePayload } from "@/lib/schedule-draft";
import { weekdaysIn } from "@/types/coaching-session-series";
import { Frequency, WEEKDAYS_ORDERED, Weekday, weekdayFromLuxon } from "@/types/recurrence";

const COUNT = 12;
const indexOf = (day: Weekday) => WEEKDAYS_ORDERED.indexOf(day);

// Mirrors generate_weekly_with_weekdays: Monday of the start's local week, step
// `weekStep` weeks, emit each listed weekday at the start's time of day, skip
// anything before the start, take `count`.
function backendWeekly(start: DateTime, weekStep: number, days: Weekday[], count: number): number[] {
  const sorted = [...new Set(days.map(indexOf))].sort((a, b) => a - b);
  const monday = start.startOf("day").minus({ days: start.weekday - 1 });
  const slots: number[] = [];
  for (let week = 0; week < count + 8; week += 1) {
    for (const day of sorted) {
      const local = monday
        .plus({ weeks: week * weekStep, days: day })
        .set({ hour: start.hour, minute: start.minute });
      if (local >= start) slots.push(local.toMillis());
    }
  }
  return slots.slice(0, count);
}

function dayNumber(at: DateTime): number {
  return Date.UTC(at.year, at.month - 1, at.day) / 86_400_000;
}

// Fixed offsets, so daylight saving can't move a day. Each start is a Monday in its display zone.
const PAIRS = [
  { shift: -2, displayZone: "UTC+14", ruleZone: "UTC-11", monday: "2026-12-14T00:30" },
  { shift: -1, displayZone: "UTC+9", ruleZone: "UTC-6", monday: "2026-12-14T09:00" },
  { shift: 0, displayZone: "UTC+9", ruleZone: "UTC-6", monday: "2026-12-14T20:00" },
  { shift: 1, displayZone: "UTC-6", ruleZone: "UTC+9", monday: "2026-12-14T20:00" },
  { shift: 2, displayZone: "UTC-11", ruleZone: "UTC+14", monday: "2026-12-14T23:30" },
];

const CADENCES = [
  { frequency: Frequency.Weekly, interval: 1, weekStep: 1 },
  { frequency: Frequency.Weekly, interval: 2, weekStep: 2 },
  { frequency: Frequency.Weekly, interval: 3, weekStep: 3 },
  { frequency: Frequency.Weekly, interval: 4, weekStep: 4 },
  { frequency: Frequency.Biweekly, interval: 1, weekStep: 2 },
  { frequency: Frequency.Biweekly, interval: 2, weekStep: 4 },
];

const SUBSETS: Weekday[][] = Array.from({ length: 127 }, (_, i) =>
  WEEKDAYS_ORDERED.filter((_day, bit) => ((i + 1) >> bit) & 1)
);

interface Case {
  convertible: boolean;
  intended: number[];
  sent: number[];
  sentDays: Weekday[];
  namedDays: Weekday[];
  ruleStartDay: Weekday;
  label: string;
}

function casesFor({ displayZone, ruleZone, monday }: (typeof PAIRS)[number]): Case[] {
  const cases: Case[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const start = DateTime.fromISO(monday, { zone: displayZone }).plus({ days: offset });
    const ruleStart = start.setZone(ruleZone);
    const startDay = weekdayFromLuxon(start.weekday);
    for (const days of SUBSETS.filter((subset) => subset.includes(startDay))) {
      for (const { frequency, interval, weekStep } of CADENCES) {
        const rule = { frequency, interval, byWeekdays: days, start };
        const sentDays =
          rulePayload({ ...rule, end: { kind: "count", count: COUNT }, timezone: displayZone, ruleZone }).by_weekdays ?? [];
        cases.push({
          convertible: repeatConvertible({ ...rule, displayZone, ruleZone }),
          intended: backendWeekly(start, weekStep, days, COUNT),
          sent: backendWeekly(ruleStart, weekStep, sentDays, COUNT),
          sentDays,
          namedDays: weekdaysIn(days, start, displayZone, ruleZone),
          ruleStartDay: weekdayFromLuxon(ruleStart.weekday),
          label: `${frequency} x${interval} on ${days.join(",")} from ${start.toISO()} in ${ruleZone}`,
        });
      }
    }
  }
  return cases;
}

describe("a rule written in the profile zone, against the backend's expansion", () => {
  it.each(PAIRS)("realizes a day shift of $shift", ({ shift, displayZone, ruleZone, monday }) => {
    const start = DateTime.fromISO(monday, { zone: displayZone });
    expect(start.weekday).toBe(1);
    expect(dayNumber(start.setZone(ruleZone)) - dayNumber(start)).toBe(shift);
  });

  describe.each(PAIRS)("with a day shift of $shift", (pair) => {
    const cases = casesFor(pair);

    it("covers every day set holding the start day, for each start day and cadence", () => {
      expect(cases).toHaveLength(7 * 64 * CADENCES.length);
    });

    it("produces the intended sessions whenever the repeat is convertible", () => {
      const unsound = cases.filter((c) => c.convertible && c.sent.join() !== c.intended.join());
      expect(unsound.map((c) => c.label)).toEqual([]);
    });

    it("refuses only repeats that would produce other sessions", () => {
      const needless = cases.filter((c) => !c.convertible && c.sent.join() === c.intended.join());
      expect(needless.map((c) => c.label)).toEqual([]);
    });

    it("always sends the start's weekday in the rule zone", () => {
      const missing = cases.filter((c) => !c.sentDays.includes(c.ruleStartDay));
      expect(missing.map((c) => c.label)).toEqual([]);
    });

    it("sends the days weekdaysIn names", () => {
      const other = cases.filter((c) => c.sentDays.join() !== c.namedDays.join());
      expect(other.map((c) => c.label)).toEqual([]);
    });

    it("refuses some repeats only when the day shifts", () => {
      expect(cases.some((c) => !c.convertible)).toBe(pair.shift !== 0);
    });
  });

  it("shows why biweekly Monday and Wednesday in Tokyo can't be a Chicago rule", () => {
    const start = DateTime.fromISO("2026-12-14T09:00", { zone: "Asia/Tokyo" });
    const days = [Weekday.Mon, Weekday.Wed];
    const zones = { displayZone: "Asia/Tokyo", ruleZone: "America/Chicago" };
    const tokyoDates = (slots: number[]) =>
      slots.map((ms) => DateTime.fromMillis(ms, { zone: "Asia/Tokyo" }).toFormat("LLL d"));

    const intended = backendWeekly(start, 2, days, COUNT);
    const sent = backendWeekly(
      start.setZone("America/Chicago"),
      2,
      weekdaysIn(days, start, "Asia/Tokyo", "America/Chicago"),
      COUNT
    );

    expect(tokyoDates(intended).slice(0, 4)).toEqual(["Dec 14", "Dec 16", "Dec 28", "Dec 30"]);
    expect(tokyoDates(sent).slice(0, 3)).toEqual(["Dec 14", "Dec 23", "Dec 28"]);
    expect(repeatConvertible({ frequency: Frequency.Biweekly, interval: 1, byWeekdays: days, start, ...zones })).toBe(false);
  });
});
