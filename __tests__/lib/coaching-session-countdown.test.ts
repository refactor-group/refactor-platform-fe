import { describe, it, expect } from "vitest";
import { DateTime } from "ts-luxon";
import {
  countdownState,
  countdownStateAfterCall,
  HeaderTone,
  headerStateLabel,
  headerTimeText,
  sessionTimeInfo,
  timesShownIn,
  callEndedAt,
  type CountdownState,
} from "@/lib/coaching-session-countdown";
import { None, Some, type Option } from "@/types/option";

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
      expect(stateAt("2026-12-03T15:00:00")).toEqual({ kind: "running", minutesLeft: 60, elapsed: 0, minutesIn: 1 });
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
      endedAt: at("2026-12-03T16:12:00"),
    });
  });

  it("freezes the countdown when the call ends early", () => {
    expect(afterCall("2026-12-03T15:50:00", "2026-12-03T15:55:00")).toEqual({
      kind: "endedEarly",
      minutes: 10,
      elapsed: 50 / 60,
      endedAt: at("2026-12-03T15:50:00"),
    });
  });

  it("stays frozen until 30 minutes after the call, then is held", () => {
    expect(afterCall("2026-12-03T16:12:00", "2026-12-03T16:41:59.999")).toMatchObject({
      kind: "endedOver",
    });
    expect(afterCall("2026-12-03T16:12:00", "2026-12-03T16:42:00")).toEqual({ kind: "held", endedAt: at("2026-12-03T16:12:00") });
  });

  it("is held 30 minutes after an early end, though still inside the slot", () => {
    expect(afterCall("2026-12-03T15:20:00", "2026-12-03T15:50:00")).toEqual({
      kind: "held",
      endedAt: at("2026-12-03T15:20:00"),
    });
  });

  it("reads a call that ended exactly at the end as 1 min over", () => {
    expect(afterCall("2026-12-03T16:00:00", "2026-12-03T16:05:00")).toEqual({
      kind: "endedOver",
      minutes: 1,
      endedAt: at("2026-12-03T16:00:00"),
    });
  });

  it("freezes a call that ended exactly at the start as the full duration early", () => {
    expect(afterCall("2026-12-03T15:00:00", "2026-12-03T15:05:00")).toEqual({
      kind: "endedEarly",
      minutes: 60,
      elapsed: 0,
      endedAt: at("2026-12-03T15:00:00"),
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

describe("header copy", () => {
  const CHICAGO = "America/Chicago";
  // 2:30 to 3:15 PM, Tuesday Aug 18 2026, in Chicago.
  const SESSION = { date: "2026-08-18T19:30:00", duration_minutes: 45 };
  const NOON = at("2026-08-18T17:00:00");
  const IDLE: CountdownState = { kind: "idle" };
  const HELD: CountdownState = { kind: "held", endedAt: at("2026-08-18T20:08:00") };
  const UPCOMING: CountdownState = { kind: "upcoming", minutes: 12 };
  const RUNNING: CountdownState = { kind: "running", minutesLeft: 27, elapsed: 0.4, minutesIn: 18 };
  const OVER: CountdownState = { kind: "over", minutes: 6 };
  const endedEarly = (iso: string): CountdownState => ({ kind: "endedEarly", minutes: 7, elapsed: 0.8, endedAt: at(iso) });
  const endedOver = (iso: string): CountdownState => ({ kind: "endedOver", minutes: 4, endedAt: at(iso) });

  describe("headerStateLabel", () => {
    const label = (state: CountdownState, now = NOON, cancelled = false, session = SESSION) =>
      headerStateLabel({ session, state, now, cancelled });
    const quiet = (text: string) => Some({ text, tone: HeaderTone.Ink2, live: false });

    it.each<[string, CountdownState]>([
      ["idle", IDLE],
      ["running", RUNNING],
      ["held", HELD],
    ])("says Cancelled for a cancelled session, %s", (_, state) => {
      expect(label(state, NOON, true)).toEqual(quiet("Cancelled"));
    });

    it("is None while idle before the end", () => {
      expect(label(IDLE)).toEqual(None);
      expect(label(IDLE, at("2026-08-18T20:14:59.999"))).toEqual(None);
    });

    it("is None while idle far ahead", () => {
      expect(label(IDLE, NOON, false, { date: "2027-03-01T19:30:00", duration_minutes: 45 })).toEqual(None);
    });

    it("says Ended while idle at or after the end", () => {
      expect(label(IDLE, at("2026-08-18T20:15:00"))).toEqual(quiet("Ended"));
      expect(label(IDLE, at("2026-08-19T17:00:00"))).toEqual(quiet("Ended"));
    });

    it("is None while idle without a valid window", () => {
      expect(label(IDLE, at("2026-08-19T17:00:00"), false, { ...SESSION, duration_minutes: 0 })).toEqual(None);
    });

    it("counts down while upcoming", () => {
      expect(label(UPCOMING)).toEqual(Some({ text: "Starts in 12 min", tone: HeaderTone.Accent, live: false }));
    });

    it("is live while running", () => {
      expect(label(RUNNING)).toEqual(Some({ text: "Live · 18 min in", tone: HeaderTone.Accent, live: true }));
    });

    it.each([
      ["2026-12-03T15:00:00", 60, "Live · 1 min in"],
      ["2026-12-03T15:29:59.999", 60, "Live · 29 min in"],
      ["2026-12-03T15:30:00", 60, "Live · 30 min left"],
      ["2026-12-03T15:59:59.999", 60, "Live · 1 min left"],
      ["2026-12-03T15:22:29.999", 45, "Live · 22 min in"],
      ["2026-12-03T15:22:30", 45, "Live · 23 min left"],
    ])("switches to the minutes left halfway: %s of %i minutes", (iso, minutes, text) => {
      const timing = { ...session, duration_minutes: minutes };
      expect(label(countdownState(timing, early, at(iso)), at(iso), false, timing)).toEqual(
        Some({ text, tone: HeaderTone.Accent, live: true })
      );
    });

    it("warns while over", () => {
      expect(label(OVER)).toEqual(Some({ text: "Live · 6 min over", tone: HeaderTone.Warning, live: true }));
    });

    it.each<[string, CountdownState]>([
      ["endedEarly", endedEarly("2026-08-18T20:08:00")],
      ["endedOver", endedOver("2026-08-18T20:19:00")],
    ])("says Ended once %s", (_, state) => {
      expect(label(state)).toEqual(quiet("Ended"));
    });

    it("says Ended once held after the end", () => {
      expect(label(HELD, at("2026-08-18T20:15:00"))).toEqual(quiet("Ended"));
    });

    it("says Ended while held before the scheduled end", () => {
      expect(label(HELD)).toEqual(quiet("Ended"));
    });
  });

  describe("headerTimeText", () => {
    const time = (state: CountdownState, now = NOON, session = SESSION, cancelled = false) =>
      headerTimeText({ session, state, now, zone: CHICAGO, cancelled });
    const startingAt = (date: string, duration_minutes = 45) => ({ date, duration_minutes });

    it.each([
      ["today", "2026-08-18T19:30:00", "Today at 2:30 PM"],
      ["tomorrow", "2026-08-19T19:30:00", "Tomorrow at 2:30 PM"],
      ["a later day", "2026-08-25T19:30:00", "Aug 25 at 2:30 PM"],
      ["another year", "2027-08-25T19:30:00", "Aug 25, 2027 at 2:30 PM"],
    ])("names the day while idle, %s", (_, date, text) => {
      expect(time(IDLE, NOON, startingAt(date))).toEqual(Some(text));
    });

    it("names the day while upcoming", () => {
      expect(time(UPCOMING, at("2026-08-18T19:18:00"))).toEqual(Some("Today at 2:30 PM"));
    });

    it.each<[string, CountdownState]>([
      ["running", RUNNING],
      ["over", OVER],
    ])("reads until the scheduled end while %s", (_, state) => {
      expect(time(state, at("2026-08-18T19:48:00"))).toEqual(Some("Until 3:15 PM"));
    });

    it.each<[string, CountdownState]>([
      ["endedEarly", endedEarly("2026-08-18T20:08:00")],
      ["endedOver", endedOver("2026-08-18T20:19:00")],
    ])("names the start, not the end, once %s", (_, state) => {
      expect(time(state, at("2026-08-18T20:25:00"))).toEqual(Some("Today at 2:30 PM"));
    });

    it("dates a session that started before midnight once ended", () => {
      const session = startingAt("2026-08-19T04:30:00", 30);
      expect(time(endedOver("2026-08-19T05:15:00"), at("2026-08-19T05:20:00"), session)).toEqual(
        Some("Aug 18 at 11:30 PM")
      );
    });

    it("names the start for a session held today", () => {
      expect(time(HELD, at("2026-08-18T21:00:00"))).toEqual(Some("Today at 2:30 PM"));
    });

    it("dates the start of a session held yesterday", () => {
      const heldYesterday: CountdownState = { kind: "held", endedAt: at("2026-08-17T20:08:00") };
      expect(time(heldYesterday, NOON, startingAt("2026-08-17T19:30:00"))).toEqual(Some("Aug 17 at 2:30 PM"));
    });

    it("names the start while idle after the end", () => {
      expect(time(IDLE, at("2026-08-18T21:00:00"))).toEqual(Some("Today at 2:30 PM"));
    });

    it("names the start while held before the scheduled end", () => {
      const heldEarly: CountdownState = { kind: "held", endedAt: at("2026-08-18T19:40:00") };
      expect(time(heldEarly, at("2026-08-18T20:10:00"))).toEqual(Some("Today at 2:30 PM"));
    });

    it("names the day for a cancelled session, whatever the state", () => {
      expect(time(RUNNING, at("2026-08-18T19:48:00"), SESSION, true)).toEqual(Some("Today at 2:30 PM"));
    });

    it("is None without a usable date", () => {
      expect(time(IDLE, NOON, startingAt("not a date"))).toEqual(None);
    });
  });

  describe("minutesIn", () => {
    const start = at("2026-08-18T19:30:00");
    it.each([
      [30, 1],
      [59, 1],
      [60, 1],
      [61, 1],
      [120, 2],
      [18 * 60 + 59, 18],
    ])("is %i s in → %i", (seconds, minutes) => {
      const state = countdownState(SESSION, start.minus({ hours: 1 }), start.plus({ seconds }));
      expect(state).toMatchObject({ kind: "running", minutesIn: minutes });
    });
  });

  it("carries the call's end", () => {
    const ended = at("2026-08-18T20:08:00");
    const state = countdownStateAfterCall(SESSION, at("2026-08-18T19:00:00"), ended, at("2026-08-18T20:10:00"));
    expect(state).toMatchObject({ kind: "endedEarly", endedAt: ended });
  });

  describe("sessionTimeInfo", () => {
    const info = (session = SESSION) => sessionTimeInfo({ session, now: NOON, zone: CHICAGO, state: IDLE, cancelled: false });

    it("spells out the day, range and length", () => {
      expect(info()).toEqual(Some("Tuesday, Aug 18, 2:30 to 3:15 PM, 45 minutes."));
    });

    it("says 1 minute", () => {
      expect(info({ ...SESSION, duration_minutes: 1 })).toEqual(
        Some("Tuesday, Aug 18, 2:30 to 2:31 PM, 1 minute.")
      );
    });

    it("adds the year when it isn't this one", () => {
      expect(info({ ...SESSION, date: "2027-08-17T19:30:00" })).toEqual(
        Some("Tuesday, Aug 17, 2027, 2:30 to 3:15 PM, 45 minutes.")
      );
    });

    it("keeps both meridiems when the range crosses noon", () => {
      expect(info({ date: "2026-08-18T16:30:00", duration_minutes: 45 })).toEqual(
        Some("Tuesday, Aug 18, 11:30 AM to 12:15 PM, 45 minutes.")
      );
    });

    it("is None without a usable date", () => {
      expect(info({ ...SESSION, date: "not a date" })).toEqual(None);
    });
  });
});

describe("callEndedAt", () => {
  const ENDED_AT = at("2026-08-18T19:20:00");
  it.each<[CountdownState, ReturnType<typeof callEndedAt>]>([
    [{ kind: "idle" }, None],
    [{ kind: "upcoming", minutes: 5 }, None],
    [{ kind: "running", minutesLeft: 30, elapsed: 0.5, minutesIn: 30 }, None],
    [{ kind: "over", minutes: 2 }, None],
    [{ kind: "endedEarly", minutes: 40, elapsed: 0.3, endedAt: ENDED_AT }, Some(ENDED_AT)],
    [{ kind: "endedOver", minutes: 2, endedAt: ENDED_AT }, Some(ENDED_AT)],
    [{ kind: "held", endedAt: ENDED_AT }, Some(ENDED_AT)],
  ])("reads %o", (state, expected) => {
    expect(callEndedAt(state)).toEqual(expected);
  });
});

describe("header copy for a past session", () => {
  // 2:00 to 3:00 PM, Tuesday Aug 18 2026, in Chicago; the call ended at 2:20.
  const SHORT = { date: "2026-08-18T19:00:00", duration_minutes: 60 };
  const CALL_ENDED = at("2026-08-18T19:20:00");
  const ENDED = Some({ text: "Ended", tone: HeaderTone.Ink2, live: false });
  const copy = (state: CountdownState, iso: string, session = SHORT) => {
    const input = { session, state, now: at(iso), cancelled: false };
    return { kind: state.kind, label: headerStateLabel(input), time: headerTimeText({ ...input, zone: "America/Chicago" }) };
  };
  const afterCallAt = (iso: string, session = SHORT, callEndedAt = CALL_ENDED) =>
    copy(countdownStateAfterCall(session, at("2026-08-18T18:55:00"), callEndedAt, at(iso)), iso, session);

  it("names the start at 2:25, while ended early", () => {
    expect(afterCallAt("2026-08-18T19:25:00")).toEqual({ kind: "endedEarly", label: ENDED, time: Some("Today at 2:00 PM") });
  });

  it.each(["2026-08-18T19:50:00", "2026-08-18T20:00:00", "2026-08-18T20:30:00"])(
    "names the start once held (%s)",
    (iso) => {
      expect(afterCallAt(iso)).toEqual({ kind: "held", label: ENDED, time: Some("Today at 2:00 PM") });
    }
  );

  it("dates the start of a session held on an earlier day", () => {
    const yesterday = { date: "2026-08-17T19:00:00", duration_minutes: 60 };
    expect(afterCallAt("2026-08-18T17:00:00", yesterday, at("2026-08-17T19:20:00"))).toEqual({
      kind: "held",
      label: ENDED,
      time: Some("Aug 17 at 2:00 PM"),
    });
  });

  it("names the start while idle after the end, with no call", () => {
    expect(copy({ kind: "idle" }, "2026-08-18T21:00:00")).toEqual({ kind: "idle", label: ENDED, time: Some("Today at 2:00 PM") });
  });

  it("dates the start while idle 6 days later", () => {
    expect(copy({ kind: "idle" }, "2026-08-24T17:00:00")).toEqual({ kind: "idle", label: ENDED, time: Some("Aug 18 at 2:00 PM") });
  });
});

describe("sessionTimeInfo once ended", () => {
  // 9:00 to 10:00 AM, Friday Dec 18 2026, in Chicago (15:00 to 16:00 UTC).
  const DEC = { date: "2026-12-18T15:00:00", duration_minutes: 60 };
  const AFTER = "2026-12-18T17:00:00";
  const UNCHANGED = Some("Friday, Dec 18, 9:00 to 10:00 AM, 60 minutes.");
  const IDLE: CountdownState = { kind: "idle" };
  const info = (iso: string, state: CountdownState = IDLE, cancelled = false, session = DEC) =>
    sessionTimeInfo({ session, now: at(iso), zone: "America/Chicago", state, cancelled });
  const endedAt = (iso: string): CountdownState => ({ kind: "held", endedAt: at(iso) });

  it("is unchanged while upcoming", () => {
    expect(info("2026-12-18T14:50:00", { kind: "upcoming", minutes: 10 })).toEqual(UNCHANGED);
  });

  it("is unchanged while live with no call ended", () => {
    expect(info("2026-12-18T15:30:00", { kind: "running", minutesLeft: 30, elapsed: 0.5, minutesIn: 30 })).toEqual(
      UNCHANGED
    );
  });

  it("is unchanged while running over, past the scheduled end", () => {
    expect(info("2026-12-18T16:05:00", { kind: "over", minutes: 5 })).toEqual(UNCHANGED);
  });

  it("says it was held after the end with no call", () => {
    expect(info(AFTER)).toEqual(
      Some("This session was held on Friday, Dec 18, 9:00 to 10:00 AM. It was set for 60 minutes.")
    );
  });

  it("says how the call ended", () => {
    expect(info(AFTER, endedAt("2026-12-18T16:12:00"))).toEqual(
      Some("This session was held on Friday, Dec 18, 9:00 to 10:00 AM. It was set for 60 minutes and ended 12 minutes over.")
    );
  });

  it.each([
    ["2026-12-18T16:01:00", "ended 1 minute over."],
    ["2026-12-18T16:00:00", "ended on time."],
    ["2026-12-18T16:00:59", "ended on time."],
    ["2026-12-18T15:45:00", "ended 15 minutes early."],
    ["2026-12-18T15:59:30", "ended on time."],
  ])("reads a call ended at %s as %s", (iso, how) => {
    const text = info(AFTER, endedAt(iso));
    expect(text.some && text.val.endsWith(` and ${how}`)).toBe(true);
  });

  it("summarizes a call that ended early, before the scheduled end", () => {
    const state: CountdownState = { kind: "endedEarly", minutes: 15, elapsed: 0.75, endedAt: at("2026-12-18T15:45:00") };
    const text = info("2026-12-18T15:50:00", state);
    expect(text.some && /^This session was held on .* ended 15 minutes early\.$/.test(text.val)).toBe(true);
  });

  it("is unchanged for a cancelled session after the end", () => {
    expect(info(AFTER, endedAt("2026-12-18T16:12:00"), true)).toEqual(UNCHANGED);
  });

  it("says 1 minute for a 1-minute session", () => {
    const text = info(AFTER, IDLE, false, { ...DEC, duration_minutes: 1 });
    expect(text.some && text.val.endsWith("It was set for 1 minute.")).toBe(true);
  });

  it("names the zone in its own note", () => {
    expect(timesShownIn("America/Chicago")).toBe("Times are shown in Chicago time.");
  });
});
