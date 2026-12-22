import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import {
  currentTimeLine,
  moveRequestAvailability,
  type MoveRequestInput,
  moveRequestHint,
  moveRequestTooLateText,
  moveToLabel,
  trimmedNote,
} from "@/lib/move-request";
import { None, Some } from "@/types/option";

const ZONE = "America/Chicago";
const at = (iso: string) => DateTime.fromISO(iso, { zone: ZONE });
const START = at("2026-08-20T14:00");

const availability = (overrides: Partial<MoveRequestInput> = {}) =>
  moveRequestAvailability({
    start: START,
    now: START.minus({ days: 3 }),
    noticeHours: Some(24),
    canSchedule: false,
    schedulingOpen: true,
    hasStarted: false,
    isCancelled: false,
    ...overrides,
  });

const before = (offset: { hours?: number; minutes?: number; seconds?: number }, noticeHours = 24) =>
  availability({ now: START.minus(offset), noticeHours: Some(noticeHours) });

describe("moveRequestAvailability", () => {
  it.each<[string, Partial<MoveRequestInput>]>([
    ["the viewer may schedule", { canSchedule: true }],
    ["scheduling is blocked", { schedulingOpen: false }],
    ["the session has started", { hasStarted: true }],
    ["the session is cancelled", { isCancelled: true }],
    ["the notice period isn't known", { noticeHours: None }],
  ])("is hidden when %s", (_, overrides) => {
    expect(availability(overrides)).toEqual({ kind: "hidden" });
  });

  it("is open at exactly the notice period, and too late a minute under", () => {
    expect(before({ hours: 24 })).toEqual({ kind: "open" });
    expect(before({ hours: 23, minutes: 59 })).toEqual({ kind: "tooLate", startsIn: "23 hours", noticeHours: 24 });
  });

  it.each([
    [{ seconds: 20 }, "1 minute"],
    [{ minutes: 1 }, "1 minute"],
    [{ minutes: 12 }, "12 minutes"],
    [{ minutes: 59 }, "59 minutes"],
    [{ minutes: 59, seconds: 59 }, "59 minutes"],
    [{ minutes: 60 }, "1 hour"],
    [{ minutes: 119 }, "1 hour"],
    [{ hours: 3 }, "3 hours"],
  ])("with %o left, starts in %s", (left, startsIn) => {
    expect(before(left)).toEqual({ kind: "tooLate", startsIn, noticeHours: 24 });
  });

  it("follows a one hour notice", () => {
    expect(before({ hours: 1 }, 1)).toEqual({ kind: "open" });
    expect(before({ minutes: 59 }, 1)).toMatchObject({ kind: "tooLate" });
  });

  it("counts elapsed hours across a daylight saving change", () => {
    // Clocks go forward on March 8, 2026: 2:00 PM the day before is only 23 hours away.
    const start = at("2026-03-08T14:00");
    expect(availability({ start, now: at("2026-03-07T14:00") })).toMatchObject({ kind: "tooLate", startsIn: "23 hours" });
    expect(availability({ start, now: at("2026-03-07T13:00") })).toEqual({ kind: "open" });
  });
});

describe("moveRequestTooLateText", () => {
  it("names the notice period, singular for one hour", () => {
    expect(moveRequestTooLateText({ kind: "tooLate", startsIn: "12 minutes", noticeHours: 24 })).toBe(
      "Available until 24 hours before the session starts. This session starts in 12 minutes."
    );
    expect(moveRequestTooLateText({ kind: "tooLate", startsIn: "1 minute", noticeHours: 1 })).toBe(
      "Available until 1 hour before the session starts. This session starts in 1 minute."
    );
  });
});

describe("the request dialog's rules", () => {
  it("writes the current time", () => {
    expect(currentTimeLine(START, 60)).toBe("Now Thu, Aug 20 at 2:00 PM, 60 minutes");
  });

  it("says why a time can't be asked for", () => {
    const now = at("2026-08-17T10:00");
    expect(moveRequestHint(None, START, now)).toEqual(Some("Pick a date and time."));
    expect(moveRequestHint(Some(START), START, now)).toEqual(Some("That's the current time. Pick a new one."));
    expect(moveRequestHint(Some(now), START, now)).toEqual(Some("That time has passed. Pick a later one."));
    expect(moveRequestHint(Some(START.plus({ days: 1 })), START, now)).toEqual(None);
  });

  it("trims the note, and an empty one is None", () => {
    expect(trimmedNote("  Dentist at two \n")).toEqual(Some("Dentist at two"));
    expect(trimmedNote(" \n ")).toEqual(None);
  });
});

describe("moveToLabel", () => {
  const now = at("2026-08-13T18:00");

  it.each([
    ["2026-08-13T19:00", "Move to Thu 7:00 PM"],
    ["2026-08-19T23:00", "Move to Wed 11:00 PM"],
    // Under 7 days away by the clock, but "Thu" would read as today.
    ["2026-08-20T15:00", "Move to Aug 20 3:00 PM"],
    ["2026-09-01T09:30", "Move to Sep 1 9:30 AM"],
  ])("for %s is %s", (requested, label) => {
    expect(moveToLabel(at(requested), now)).toBe(label);
  });
});
