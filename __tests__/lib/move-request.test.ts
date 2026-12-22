import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import {
  busyTimesWindow,
  moveRequestAvailability,
  moveRequestTooLateText,
  moveToLabel,
  ownPendingRequest,
} from "@/lib/move-request";
import { MoveRequestStatus } from "@/types/move-request";
import { None, Some } from "@/types/option";
import { createMockMoveRequest, createMockSession } from "../test-utils";

const ZONE = "America/Chicago";
const at = (iso: string) => DateTime.fromISO(iso, { zone: ZONE });
const START = at("2026-08-20T14:00");

type Input = Parameters<typeof moveRequestAvailability>[0];
const availability = (overrides: Partial<Input> = {}) =>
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
  it.each<[string, Partial<Input>]>([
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

describe("busyTimesWindow", () => {
  const NOW = at("2026-08-17T10:00");

  it("covers the whole month in its own zone", () => {
    const window = busyTimesWindow(at("2026-09-14"), NOW);
    if (window.none) throw new Error("expected a window");
    expect(window.val.from.toISO()).toBe("2026-09-01T00:00:00.000-05:00");
    expect(window.val.to.toISO()).toBe("2026-10-01T00:00:00.000-05:00");
  });

  it.each([
    ["under way", "2026-08-01", true],
    ["starting within 90 days", "2026-11-01", true],
    ["starting more than 90 days ahead", "2026-12-01", false],
    ["already over", "2026-07-01", false],
  ])("for a month %s", (_, month, asked) => {
    expect(busyTimesWindow(at(month), NOW).some).toBe(asked);
  });
});

describe("ownPendingRequest", () => {
  type OwnInput = Parameters<typeof ownPendingRequest>[0];
  const asked = (status = MoveRequestStatus.Pending) =>
    createMockSession({ date: "2026-08-20T19:00:00", move_request: Some(createMockMoveRequest({ status })) });
  const isOwn = (overrides: Partial<OwnInput> = {}) =>
    ownPendingRequest({
      session: asked(),
      userId: "user-2",
      now: START.minus({ minutes: 1 }),
      isCancelled: false,
      ...overrides,
    }).some;

  it("is the requester's pending request until the start", () => expect(isOwn()).toBe(true));

  it.each<[string, Partial<OwnInput>]>([
    ["at the start", { now: START }],
    ["for the scheduler", { userId: "user-1" }],
    ["for a cancelled session", { isCancelled: true }],
    ["without a request", { session: createMockSession() }],
    ["once declined", { session: asked(MoveRequestStatus.Declined) }],
    ["once accepted", { session: asked(MoveRequestStatus.Accepted) }],
    ["once withdrawn", { session: asked(MoveRequestStatus.Withdrawn) }],
    ["once lapsed", { session: asked(MoveRequestStatus.Lapsed) }],
  ])("is None %s", (_, overrides) => expect(isOwn(overrides)).toBe(false));
});
