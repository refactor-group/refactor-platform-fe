import { describe, it, expect } from "vitest";
import { DateTime } from "ts-luxon";
import {
  countdownLabel,
  countdownState,
  countdownStateAfterCall,
  datePrefix,
  type CountdownState,
} from "@/lib/coaching-session-countdown";
import { None, Some } from "@/types/option";

// 15:00 to 16:00 UTC; the backend sends naive UTC.
const session = { date: "2026-12-03T15:00:00", duration_minutes: 60 };
const at = (iso: string) => DateTime.fromISO(iso, { zone: "utc" });
const early = at("2026-12-03T14:00:00");
const stateAt = (iso: string, arrivedAt = early) => countdownState(session, arrivedAt, at(iso));

describe("countdownState", () => {
  describe("before the start", () => {
    it("is idle more than 15 minutes out", () => {
      expect(stateAt("2026-12-03T14:44:59.999")).toEqual({ kind: "idle" });
    });

    it("counts down from exactly 15 minutes out", () => {
      expect(stateAt("2026-12-03T14:45:00")).toEqual({ kind: "upcoming", minutes: 15 });
    });

    it("rounds the minutes to the start up", () => {
      expect(stateAt("2026-12-03T14:47:30")).toEqual({ kind: "upcoming", minutes: 13 });
    });

    it("never says 0 minutes to the start", () => {
      expect(stateAt("2026-12-03T14:59:59.999")).toEqual({ kind: "upcoming", minutes: 1 });
    });

    it("ignores time zones other than UTC", () => {
      const now = DateTime.fromISO("2026-12-03T08:47:30", { zone: "America/Chicago" });
      expect(countdownState(session, early, now)).toEqual({ kind: "upcoming", minutes: 13 });
    });
  });

  describe("while running", () => {
    it("runs from exactly the start", () => {
      expect(stateAt("2026-12-03T15:00:00")).toEqual({ kind: "running", minutesLeft: 60, elapsed: 0 });
    });

    it("rounds the minutes left up", () => {
      const state = stateAt("2026-12-03T15:36:30");
      expect(state).toMatchObject({ kind: "running", minutesLeft: 24 });
      if (state.kind === "running") expect(state.elapsed).toBeCloseTo(36.5 / 60, 10);
    });

    it("keeps whole minutes exact", () => {
      expect(stateAt("2026-12-03T15:37:00")).toMatchObject({ kind: "running", minutesLeft: 23 });
    });

    it("is still running 1 ms before the end", () => {
      const state = stateAt("2026-12-03T15:59:59.999");
      expect(state).toMatchObject({ kind: "running", minutesLeft: 1 });
      if (state.kind === "running") expect(state.elapsed).toBeLessThan(1);
    });

    it("runs whatever the arrival time", () => {
      expect(stateAt("2026-12-03T15:30:00", at("2026-12-03T15:29:00")).kind).toBe("running");
    });
  });

  describe("after the end, for someone who arrived before it", () => {
    it("is 1 min over from exactly the end", () => {
      expect(stateAt("2026-12-03T16:00:00")).toEqual({ kind: "over", minutes: 1 });
    });

    it("holds 1 min over until 2 minutes have passed", () => {
      expect(stateAt("2026-12-03T16:01:59.999")).toEqual({ kind: "over", minutes: 1 });
      expect(stateAt("2026-12-03T16:02:00")).toEqual({ kind: "over", minutes: 2 });
    });

    it("has no cap", () => {
      expect(stateAt("2026-12-03T18:08:59")).toEqual({ kind: "over", minutes: 128 });
    });

    it("counts someone who arrived 1 ms before the end", () => {
      expect(stateAt("2026-12-03T16:05:00", at("2026-12-03T15:59:59.999"))).toEqual({
        kind: "over",
        minutes: 5,
      });
    });
  });

  describe("after the end, for someone who arrived after it", () => {
    it("is idle when they arrived exactly at the end", () => {
      expect(stateAt("2026-12-03T16:05:00", at("2026-12-03T16:00:00"))).toEqual({ kind: "idle" });
    });

    it("is idle when they arrived later", () => {
      expect(stateAt("2026-12-03T17:00:00", at("2026-12-03T16:30:00"))).toEqual({ kind: "idle" });
    });
  });

  describe("unusable sessions", () => {
    it.each([
      ["an empty date", { date: "", duration_minutes: 60 }],
      ["an unparseable date", { date: "not a date", duration_minutes: 60 }],
      ["a zero duration", { date: "2026-12-03T15:00:00", duration_minutes: 0 }],
      ["a negative duration", { date: "2026-12-03T15:00:00", duration_minutes: -30 }],
      ["a NaN duration", { date: "2026-12-03T15:00:00", duration_minutes: Number.NaN }],
      ["an infinite duration", { date: "2026-12-03T15:00:00", duration_minutes: Number.POSITIVE_INFINITY }],
    ])("is idle for %s, at any time", (_, bad) => {
      for (const iso of ["2026-12-03T14:50:00", "2026-12-03T15:30:00", "2026-12-03T16:30:00"]) {
        expect(countdownState(bad, early, at(iso))).toEqual({ kind: "idle" });
      }
    });
  });
});

describe("countdownStateAfterCall", () => {
  const afterCall = (endedIso: string, nowIso: string, arrivedAt = early) =>
    countdownStateAfterCall(session, arrivedAt, at(endedIso), at(nowIso));

  it("freezes overtime at the call's end", () => {
    expect(afterCall("2026-12-03T16:12:00", "2026-12-03T16:25:00")).toEqual({
      kind: "endedOver",
      minutes: 12,
    });
  });

  it("freezes the countdown when the call ends early", () => {
    expect(afterCall("2026-12-03T15:50:00", "2026-12-03T15:55:00")).toEqual({
      kind: "endedEarly",
      minutes: 10,
      elapsed: 50 / 60,
    });
  });

  it("stays frozen until 30 minutes after the call, then is held", () => {
    expect(afterCall("2026-12-03T16:12:00", "2026-12-03T16:41:59.999")).toMatchObject({
      kind: "endedOver",
    });
    expect(afterCall("2026-12-03T16:12:00", "2026-12-03T16:42:00")).toEqual({ kind: "held" });
  });

  it("is held 30 minutes after an early end, though still inside the slot", () => {
    expect(afterCall("2026-12-03T15:20:00", "2026-12-03T15:50:00")).toEqual({ kind: "held" });
  });

  it("reads a call that ended exactly at the end as 1 min over", () => {
    expect(afterCall("2026-12-03T16:00:00", "2026-12-03T16:05:00")).toEqual({
      kind: "endedOver",
      minutes: 1,
    });
  });

  it("freezes a call that ended exactly at the start as the full duration early", () => {
    expect(afterCall("2026-12-03T15:00:00", "2026-12-03T15:05:00")).toEqual({
      kind: "endedEarly",
      minutes: 60,
      elapsed: 0,
    });
  });

  it("keeps the live countdown when the call ended before the start", () => {
    expect(afterCall("2026-12-03T14:50:00", "2026-12-03T15:30:00")).toMatchObject({
      kind: "running",
      minutesLeft: 30,
    });
    expect(afterCall("2026-12-03T14:50:00", "2026-12-03T16:05:00")).toEqual({ kind: "over", minutes: 5 });
  });

  it("shows no overtime to someone who arrived after the end", () => {
    expect(
      afterCall("2026-12-03T16:10:00", "2026-12-03T16:15:00", at("2026-12-03T16:05:00"))
    ).toEqual({ kind: "idle" });
  });
});

describe("countdownLabel", () => {
  it.each<[CountdownState, ReturnType<typeof countdownLabel>]>([
    [{ kind: "upcoming", minutes: 12 }, Some("Starts in 12 min")],
    [{ kind: "upcoming", minutes: 1 }, Some("Starts in 1 min")],
    [{ kind: "running", minutesLeft: 23, elapsed: 0.6 }, Some("23 min left")],
    [{ kind: "running", minutesLeft: 2, elapsed: 0.97 }, Some("2 min left")],
    [{ kind: "running", minutesLeft: 1, elapsed: 0.99 }, Some("Under 1 min left")],
    [{ kind: "over", minutes: 1 }, Some("1 min over")],
    [{ kind: "over", minutes: 8 }, Some("8 min over")],
    [{ kind: "endedEarly", minutes: 10, elapsed: 0.8 }, Some("Ended 10 min early")],
    [{ kind: "endedOver", minutes: 12 }, Some("Ended 12 min over")],
    [{ kind: "held" }, None],
    [{ kind: "idle" }, None],
  ])("labels %o", (state, label) => {
    expect(countdownLabel(state)).toEqual(label);
  });
});

describe("datePrefix", () => {
  const prefixAt = (state: CountdownState, iso: string) => datePrefix(session, state, at(iso));

  it("has no prefix while the countdown runs", () => {
    expect(prefixAt({ kind: "running", minutesLeft: 30, elapsed: 0.5 }, "2026-12-03T15:30:00")).toEqual(None);
  });

  it("has no prefix in overtime, though the session is past", () => {
    expect(prefixAt({ kind: "over", minutes: 5 }, "2026-12-03T16:05:00")).toEqual(None);
  });

  it("has no prefix while a call's end is frozen", () => {
    expect(prefixAt({ kind: "endedEarly", minutes: 10, elapsed: 0.8 }, "2026-12-03T15:55:00")).toEqual(None);
    expect(prefixAt({ kind: "endedOver", minutes: 12 }, "2026-12-03T16:25:00")).toEqual(None);
  });

  it("says Held on once held, even inside the session's window", () => {
    expect(prefixAt({ kind: "held" }, "2026-12-03T15:50:00")).toEqual(Some("Held on"));
  });

  it("says Scheduled for while counting down to the start", () => {
    expect(prefixAt({ kind: "upcoming", minutes: 10 }, "2026-12-03T14:50:00")).toEqual(Some("Scheduled for"));
  });

  it("says Scheduled for when idle before the start", () => {
    expect(prefixAt({ kind: "idle" }, "2026-12-03T12:00:00")).toEqual(Some("Scheduled for"));
  });

  it("has no prefix when idle inside the session's window (a canceled session)", () => {
    expect(prefixAt({ kind: "idle" }, "2026-12-03T15:00:00")).toEqual(None);
    expect(prefixAt({ kind: "idle" }, "2026-12-03T15:59:59.999")).toEqual(None);
  });

  it("says Held on from exactly the end when idle", () => {
    expect(prefixAt({ kind: "idle" }, "2026-12-03T16:00:00")).toEqual(Some("Held on"));
  });

  it("says Held on long after the end when idle", () => {
    expect(prefixAt({ kind: "idle" }, "2026-12-04T09:00:00")).toEqual(Some("Held on"));
  });

  it("says Held on after the start when the duration is unusable", () => {
    const zero = { ...session, duration_minutes: 0 };
    expect(datePrefix(zero, { kind: "idle" }, at("2026-12-03T15:30:00"))).toEqual(Some("Held on"));
  });

  it("says Scheduled for before the start when the duration is unusable", () => {
    const zero = { ...session, duration_minutes: 0 };
    expect(datePrefix(zero, { kind: "idle" }, at("2026-12-03T14:30:00"))).toEqual(Some("Scheduled for"));
  });

  it("says Scheduled for when the date is missing", () => {
    const undated = { ...session, date: "" };
    expect(datePrefix(undated, { kind: "idle" }, at("2026-12-03T15:30:00"))).toEqual(Some("Scheduled for"));
  });
});
