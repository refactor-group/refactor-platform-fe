import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import type { PersonCalendar } from "@/lib/person-calendar";
import { None, Some } from "@/types/option";
import { moveChoices } from "@/lib/week-grid/move-choices";
import { createMockEnrichedSession } from "../../test-utils";

const TZ = "America/Chicago";
const at = (iso: string) => DateTime.fromISO(iso, { zone: TZ });
const HOURS = { start: 8 * 60, end: 17 * 60 + 30 };
// Session dates are UTC: Tuesday 2:30 PM and Thursday 10:00 AM in Chicago.
const MOVING = createMockEnrichedSession({ id: "moving", date: "2026-08-18T19:30:00", duration_minutes: 50 });
const OTHER = createMockEnrichedSession({ id: "other", date: "2026-08-20T15:00:00", duration_minutes: 50 });
const TUESDAY = at("2026-08-18T00:00");
const THURSDAY = at("2026-08-20T00:00");

// The shown week and whatever of its neighbours has loaded.
const THIS_WEEK = { from: at("2026-08-17T00:00"), to: at("2026-08-24T00:00") };
const known = (...busy: [string, string][]): PersonCalendar => ({
  busy: busy.map(([start, end]) => ({ id: start, personName: None, start: at(start), end: at(end) })),
  calendarOn: () => ({ kind: "known" }),
});
const choices = (
  now = at("2026-08-17T07:00"),
  sessions = [MOVING, OTHER],
  loaded = THIS_WEEK,
  calendar: PersonCalendar = known()
) => moveChoices(MOVING, { sessions, viewerId: "coach-1", timezone: TZ, hours: HOURS, now, known: loaded, calendar });
const withCalendar = (calendar: PersonCalendar) => choices(undefined, undefined, undefined, calendar);
const clock = (times: DateTime[]) => times.map((t) => t.toFormat("HH:mm"));

describe("moveChoices", () => {
  it("suggests a few free times in order, the session's own time of day among them", () => {
    const times = choices().suggestionsFor(THURSDAY);
    expect(times.length).toBeGreaterThan(0);
    expect(times.length).toBeLessThanOrEqual(5);
    expect(clock(times)).toContain("14:30");
    expect([...times].sort((a, b) => a.toMillis() - b.toMillis())).toEqual(times);
    expect(times.every((t) => t.hasSame(THURSDAY, "day"))).toBe(true);
  });

  it("never suggests a time that overlaps another session", () => {
    const times = clock(choices().suggestionsFor(THURSDAY));
    expect(times).not.toContain("09:30");
    expect(times).not.toContain("10:00");
  });

  it("never suggests the current time or a time already past", () => {
    const times = choices(at("2026-08-18T13:00")).suggestionsFor(TUESDAY);
    expect(clock(times)).not.toContain("14:30");
    expect(times.every((t) => t >= at("2026-08-18T13:00"))).toBe(true);
  });

  it("lists the day's other sessions, never the one moving", () => {
    expect(choices().busyOn(THURSDAY).map((b) => b.id)).toEqual(["other"]);
    expect(choices().busyOn(TUESDAY)).toEqual([]);
  });

  it("finds an overlap with another session, with a free time instead", () => {
    const clash = choices().clashAt(at("2026-08-20T10:15"));
    expect(clash.some && clash.val.session.id).toBe("other");
    expect(clash.some && clash.val.instead.some).toBe(true);
  });

  it("doesn't count the moving session as an overlap", () => {
    expect(choices().clashAt(at("2026-08-18T14:45")).none).toBe(true);
  });

  it("sees an overlap in the next week when that week's sessions are passed in", () => {
    // Monday, August 24, midnight in Chicago.
    const nextMonday = createMockEnrichedSession({ id: "next-monday", date: "2026-08-24T05:00:00", duration_minutes: 50 });
    const loaded = { from: THIS_WEEK.from, to: at("2026-08-31T00:00") };
    const clash = choices(undefined, [MOVING, OTHER, nextMonday], loaded).clashAt(at("2026-08-23T23:45"));
    expect(clash.some && clash.val.session.id).toBe("next-monday");
  });

  it("covers only times whose whole session falls inside the loaded span", () => {
    expect(choices().covers(at("2026-08-23T10:00"))).toBe(true);
    expect(choices().covers(at("2026-08-23T23:45"))).toBe(false);
    const loaded = { from: THIS_WEEK.from, to: at("2026-08-31T00:00") };
    expect(choices(undefined, undefined, loaded).covers(at("2026-08-23T23:45"))).toBe(true);
  });
});

describe("moveChoices around the other person", () => {
  const BUSY = known(["2026-08-20T11:00", "2026-08-20T11:30"], ["2026-08-20T14:30", "2026-08-20T15:00"]);
  const instead = (calendar: PersonCalendar) => {
    const clash = withCalendar(calendar).clashAt(at("2026-08-20T10:15"));
    return clash.some && clash.val.instead.some ? clash.val.instead.val.toFormat("HH:mm") : "none";
  };

  it("skips their times in the suggestions and the instead", () => {
    expect(clock(withCalendar(known()).suggestionsFor(THURSDAY))).toContain("14:30");
    const times = clock(withCalendar(BUSY).suggestionsFor(THURSDAY));
    expect(times).not.toContain("14:30");
    expect(times).not.toContain("11:00");
    expect(instead(known())).toBe("11:15");
    expect(instead(BUSY)).toBe("11:45");
  });

  it("never lists their times or counts them as an overlap", () => {
    expect(withCalendar(BUSY).busyOn(THURSDAY).map((b) => b.id)).toEqual(["other"]);
    expect(withCalendar(BUSY).clashAt(at("2026-08-20T14:30"))).toEqual(None);
  });

  it("suggests nothing while they're being read, and skips what's known when they can't all be", () => {
    const stuck = (kind: "checking" | "failed" | "unknown"): PersonCalendar => ({ ...BUSY, calendarOn: () => ({ kind }) });
    expect(withCalendar(stuck("checking")).suggestionsFor(THURSDAY)).toEqual([]);
    expect(instead(stuck("checking"))).toBe("none");
    for (const kind of ["failed", "unknown"] as const) {
      expect(clock(withCalendar(stuck(kind)).suggestionsFor(THURSDAY))).toEqual(clock(withCalendar(BUSY).suggestionsFor(THURSDAY)));
      expect(instead(stuck(kind))).toBe("11:45");
    }
  });

  it("says when a time meets theirs", () => {
    const line = (time: string) => withCalendar(BUSY).personLineAt(THURSDAY, Some(at(`2026-08-20T${time}`)));
    expect(line("14:45")).toEqual(Some("Alex is busy then."));
    expect(line("14:00")).toEqual(Some("This will overlap with a time Alex is not available."));
    expect(line("15:00")).toEqual(None);
    const busy = (time: string) => withCalendar(BUSY).personBusyAt(at(`2026-08-20T${time}`));
    expect([busy("14:45"), busy("14:00"), busy("15:00")]).toEqual([true, true, false]);
  });
});
