import { describe, expect, it } from "vitest";
import { schedulablePeople } from "@/lib/people";
import {
  busySessions,
  clashFor,
  occurrenceCount,
  pickerPeople,
  prefillWhen,
  resolveDays,
  resolveSlots,
  scheduleHint,
  scheduleRail,
  seriesPayload,
  sessionPayload,
  usualFor,
} from "@/lib/schedule-draft";
import { StepKind } from "@/lib/scheduling";
import { type Option, None, Some } from "@/types/option";
import { Provider } from "@/types/provider";
import { Frequency, Weekday } from "@/types/recurrence";
import { EHAB, PRIYA, at as fixtureAt } from "../../components/ui/new-session/fixtures";
import { ALL, E_18, ME, NEAREST, NOW, P_18, RELATIONSHIPS, ZONE, at, session } from "./roster";
import { COLLEAGUE_VIEWER, createMockRelationship } from "../../test-utils";
import { RelationshipKind } from "@/types/coaching-relationship";

const NINE_TO_FIVE = { start: 9 * 60, end: 17 * 60 };

const iso = (dt: Option<{ toISO: () => string | null }>) => (dt.some ? dt.val.toISO() : "none");
const times = (dts: { toFormat: (f: string) => string }[]) => dts.map((d) => d.toFormat("HH:mm"));
const people = () => schedulablePeople(ME, RELATIONSHIPS);

describe("schedulablePeople", () => {
  it("lists only the people I coach, by name", () => {
    expect(people().map((p) => p.person.fullName)).toEqual(["Dana Fox", "Ehab Badawi", "Priya Raman", "Sara Lin"]);
    expect(people().find((p) => p.person.fullName === "Ehab Badawi")?.relationshipIds).toEqual(["rel-e"]);
  });

  it("lists a colleague, whichever seat I'm stored in", () => {
    const colleague = createMockRelationship(
      { id: "rel-c", kind: RelationshipKind.Colleague, coach_id: "mate", coachee_id: ME, viewer: COLLEAGUE_VIEWER },
      { coach: { first_name: "Mate", last_name: "Peer" } }
    );
    const names = schedulablePeople(ME, [...RELATIONSHIPS, colleague]).map((p) => p.person.fullName);
    expect(names).toContain("Mate Peer");
  });

  it("leaves out someone whose leaving blocks scheduling", () => {
    const blocked = RELATIONSHIPS.map((r) => (r.id === "rel-e" ? { ...r, scheduling_blocked_by: "ehab" } : r));
    expect(schedulablePeople(ME, blocked).map((p) => p.person.fullName)).not.toContain("Ehab Badawi");
  });
});

describe("busySessions", () => {
  it("names the other person and places the session in my zone", () => {
    const [busy] = busySessions([E_18], ME, ZONE);
    expect(busy.id).toBe("e-18");
    expect(busy.personName).toEqual(Some("Ehab Badawi"));
    expect(busy.start.toISO()).toBe(at("2026-08-18T14:30").toISO());
    expect(busy.end.toISO()).toBe(at("2026-08-18T15:20").toISO());
  });

  it("names my coach when I'm the coachee", () => {
    const mine = session({
      id: "b-19",
      relationshipId: "rel-b",
      person: { id: "boss", first: "Boss", last: "Person" },
      start: "2026-08-19T11:00",
      asCoachee: true,
    });
    expect(busySessions([mine], ME, ZONE)[0].personName).toEqual(Some("Boss Person"));
  });
});

describe("usualFor", () => {
  it("takes an upcoming series session's weekday and time", () => {
    const usual = usualFor(["rel-e"], ALL, NOW, ZONE);
    expect(usual).toEqual(Some({ weekday: 2, minute: 14 * 60 + 30 }));
  });

  it("falls back to the most common past start", () => {
    expect(usualFor(["rel-s"], ALL, NOW, ZONE)).toEqual(Some({ weekday: 4, minute: 9 * 60 }));
  });

  it("is None without a series or a repeated time", () => {
    expect(usualFor(["rel-p"], ALL, NOW, ZONE)).toEqual(None);
    expect(usualFor(["rel-x"], ALL, NOW, ZONE)).toEqual(None);
  });
});

describe("pickerPeople", () => {
  it("orders by activity, with sub-lines and inactive people flagged", () => {
    const picked = pickerPeople({ people: people(), nearest: Some(NEAREST), history: ALL, now: NOW, timezone: ZONE });
    expect(picked.map((p) => [p.fullName, p.subline, p.inactive])).toEqual([
      ["Ehab Badawi", Some("Usually Tuesdays, 2:30 PM"), false],
      ["Priya Raman", Some("Last session Aug 10"), false],
      ["Sara Lin", Some("Usually Thursdays, 9:00 AM"), false],
      ["Dana Fox", Some("Last session Jun 1"), true],
    ]);
    expect(picked[0]).toMatchObject({ userId: "ehab", initials: "EB" });
  });

  it("says when a first session is coming up, or that there are none", () => {
    const first = session({
      id: "n-20",
      relationshipId: "rel-d",
      person: { id: "dana", first: "Dana", last: "Fox" },
      start: "2026-08-20T10:00",
    });
    const picked = pickerPeople({ people: people(), nearest: Some([first]), history: [first], now: NOW, timezone: ZONE });
    const sublines = Object.fromEntries(picked.map((p) => [p.fullName, p.subline]));
    expect(sublines["Dana Fox"]).toEqual(Some("First session Thursday"));
    expect(sublines["Sara Lin"]).toEqual(Some("No sessions yet"));
  });

  it("keeps name order and hides no one until activity loads", () => {
    const picked = pickerPeople({ people: people(), nearest: None, history: [], now: NOW, timezone: ZONE });
    expect(picked.map((p) => p.fullName)).toEqual(["Dana Fox", "Ehab Badawi", "Priya Raman", "Sara Lin"]);
    expect(picked.every((p) => !p.inactive)).toBe(true);
  });
});

describe("prefillWhen", () => {
  const thursday9 = Some({ weekday: 4, minute: 9 * 60 });

  it("uses the next date on the usual weekday, at the usual time", () => {
    const when = prefillWhen({ requested: None, usual: thursday9, now: NOW });
    expect(when.day.some && when.day.val.toISODate()).toBe("2026-08-20");
    expect(iso(when.start)).toBe(at("2026-08-20T09:00").toISO());
  });

  it("skips today when the usual time has passed, keeps it when it hasn't", () => {
    const monday = (minute: number) => prefillWhen({ requested: None, usual: Some({ weekday: 1, minute }), now: NOW });
    expect(iso(monday(9 * 60).start)).toBe(at("2026-08-24T09:00").toISO());
    expect(iso(monday(11 * 60).start)).toBe(at("2026-08-17T11:00").toISO());
  });

  it("keeps a requested date and still offers the usual time, unless it has passed", () => {
    const on = (date: string) =>
      prefillWhen({ requested: Some(at(date)), usual: Some({ weekday: 2, minute: 9 * 60 }), now: NOW });
    expect(iso(on("2026-08-19").start)).toBe(at("2026-08-19T09:00").toISO());
    const today = on("2026-08-17");
    expect(today.day.some && today.day.val.toISODate()).toBe("2026-08-17");
    expect(today.start).toEqual(None);
  });

  it("prefills nothing without a request or a usual slot", () => {
    expect(prefillWhen({ requested: None, usual: None, now: NOW })).toEqual({ day: None, start: None });
  });
});

describe("clashFor", () => {
  const busy = [EHAB, PRIYA];

  it("returns the first overlapping session and the next free start", () => {
    const clash = clashFor({ start: fixtureAt("2026-08-18T14:30"), minutes: 50 }, busy, Some([]), NINE_TO_FIVE);
    expect(clash.some && clash.val.session.id).toBe("s-ehab");
    expect(clash.some && iso(clash.val.instead)).toBe(fixtureAt("2026-08-18T15:30").toISO());
  });

  it("is None for a free slot", () => {
    expect(clashFor({ start: fixtureAt("2026-08-18T15:30"), minutes: 50 }, busy, Some([]), NINE_TO_FIVE)).toEqual(None);
  });

  it("skips the other person's times for the instead, but never names them as the overlap", () => {
    const slot = { start: fixtureAt("2026-08-18T14:30"), minutes: 50 };
    const theirs = [{ ...PRIYA, start: fixtureAt("2026-08-18T14:00"), end: fixtureAt("2026-08-18T15:45") }];
    const clash = clashFor(slot, [EHAB], Some(theirs), NINE_TO_FIVE);
    expect(clash.some && [clash.val.session.id, clash.val.others]).toEqual(["s-ehab", []]);
    expect(clash.some && iso(clash.val.instead)).toBe(fixtureAt("2026-08-18T16:00").toISO());
    expect(clashFor(slot, [], Some(theirs), NINE_TO_FIVE)).toEqual(None);
  });

  it("offers no instead while the other person's times are being read", () => {
    const clash = clashFor({ start: fixtureAt("2026-08-18T14:30"), minutes: 50 }, busy, None, NINE_TO_FIVE);
    expect(clash.some && clash.val.session.id).toBe("s-ehab");
    expect(clash.some && clash.val.instead).toEqual(None);
  });

  it("offers no instead when nothing is free before the day ends", () => {
    const clash = clashFor({ start: fixtureAt("2026-08-18T16:00"), minutes: 60 }, busy, Some([]), NINE_TO_FIVE);
    expect(clash.some && clash.val.session.id).toBe("s-priya");
    expect(clash.some && clash.val.instead).toEqual(None);
  });
});

describe("resolveDays", () => {
  it("is the clash's Monday-to-Sunday week, with past days marked", () => {
    const days = resolveDays(fixtureAt("2026-08-18T14:30"), fixtureAt("2026-08-19T08:00"));
    expect(days.map((d) => d.day.toISODate())).toEqual([
      "2026-08-17",
      "2026-08-18",
      "2026-08-19",
      "2026-08-20",
      "2026-08-21",
      "2026-08-22",
      "2026-08-23",
    ]);
    expect(days.map((d) => d.past)).toEqual([true, true, false, false, false, false, false]);
  });
});

describe("resolveSlots", () => {
  const newSlot = { start: fixtureAt("2026-08-18T14:30"), minutes: 50 };

  it("lists free 30-minute starts for the other session, around the new one", () => {
    const slots = resolveSlots({
      day: fixtureAt("2026-08-18T00:00"),
      clash: EHAB,
      newSlot,
      busy: [EHAB, PRIYA],
      hours: NINE_TO_FIVE,
      now: fixtureAt("2026-08-17T10:00"),
    });
    expect(times(slots)).toEqual([
      "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00", "13:30", "15:30",
    ]);
  });

  it("fills a free day inside working hours", () => {
    const slots = resolveSlots({
      day: fixtureAt("2026-08-19T00:00"),
      clash: EHAB,
      newSlot,
      busy: [EHAB, PRIYA],
      hours: NINE_TO_FIVE,
      now: fixtureAt("2026-08-17T10:00"),
    });
    expect(slots).toHaveLength(15);
    expect(times(slots).slice(-1)).toEqual(["16:00"]);
  });
});

describe("occurrenceCount", () => {
  const start = at("2026-08-20T09:00");

  it("is the count when the series ends after a number of sessions", () => {
    expect(
      occurrenceCount({ start, untilZone: ZONE, frequency: Frequency.Weekly, interval: 1, byWeekdays: [Weekday.Thu], end: { kind: "count", count: 8 } })
    ).toBe(8);
  });

  it("counts dates through an end date, inclusive", () => {
    const until = (date: string) => ({ kind: "until" as const, until: date });
    expect(occurrenceCount({ start, untilZone: ZONE, frequency: Frequency.Weekly, interval: 1, byWeekdays: [Weekday.Thu], end: until("2026-09-10") })).toBe(4);
    expect(
      occurrenceCount({ start, untilZone: ZONE, frequency: Frequency.Weekly, interval: 1, byWeekdays: [Weekday.Tue, Weekday.Thu], end: until("2026-09-01") })
    ).toBe(4);
    expect(occurrenceCount({ start, untilZone: ZONE, frequency: Frequency.Biweekly, interval: 1, byWeekdays: [Weekday.Thu], end: until("2026-09-17") })).toBe(3);
    expect(occurrenceCount({ start, untilZone: ZONE, frequency: Frequency.Monthly, interval: 1, byWeekdays: [], end: until("2026-12-15") })).toBe(4);
    expect(occurrenceCount({ start, untilZone: ZONE, frequency: Frequency.Weekly, interval: 1, byWeekdays: [Weekday.Thu], end: until("2026-08-19") })).toBe(0);
    expect(occurrenceCount({ start, untilZone: ZONE, frequency: Frequency.Weekly, interval: 3, byWeekdays: [Weekday.Thu], end: until("2026-10-01") })).toBe(3);
  });
});

describe("sessionPayload", () => {
  it("stores the start as naive UTC with the duration and provider", () => {
    const payload = sessionPayload({
      relationshipId: "rel-s",
      start: at("2026-08-20T09:00"),
      minutes: 50,
      provider: Some(Provider.Google),
    });
    expect(payload).toMatchObject({
      coaching_relationship_id: "rel-s",
      date: "2026-08-20T14:00:00",
      duration_minutes: 50,
      provider: Provider.Google,
    });
    const without = sessionPayload({ relationshipId: "rel-s", start: at("2026-08-20T09:00"), minutes: 50, provider: None });
    expect(without.provider).toBeUndefined();
  });
});

describe("seriesPayload", () => {
  const input = { relationshipId: "rel-s", start: at("2026-08-20T09:00"), minutes: 50, timezone: ZONE, ruleZone: ZONE };

  it("builds a weekly series ending after a count", () => {
    expect(
      seriesPayload({ ...input, frequency: Frequency.Weekly, byWeekdays: [Weekday.Thu], end: { kind: "count", count: 8 } })
    ).toEqual({
      coaching_relationship_id: "rel-s",
      start_at: "2026-08-20T14:00:00",
      duration_minutes: 50,
      recurrence: { frequency: Frequency.Weekly, by_weekdays: [Weekday.Thu], count: 8 },
    });
  });

  it("sends an end date as the end of that day, and no weekdays for monthly", () => {
    const payload = seriesPayload({
      ...input,
      frequency: Frequency.Monthly,
      byWeekdays: [Weekday.Thu],
      end: { kind: "until", until: "2026-12-15" },
    });
    expect(payload.recurrence).toEqual({ frequency: Frequency.Monthly, until: "2026-12-16T05:59:59" });
  });
});

describe("scheduleRail", () => {
  const order = [StepKind.Who, StepKind.When, StepKind.Repeat];
  const withClash = [...order, StepKind.Resolve];
  const start = Some(fixtureAt("2026-08-18T14:30"));

  it("shows placeholders and the current step before anything is chosen", () => {
    expect(
      scheduleRail({
        order,
        step: StepKind.Who,
        personName: None,
        start: None,
        repeat: { kind: "none" },
        clash: None,
        resolution: { kind: "unresolved" },
      })
    ).toEqual([
      { id: "who", label: "Who", value: "Choose a person to schedule a session with", done: false, current: true },
      { id: "when", label: "When", value: "Set a date and time", done: false, current: false },
      { id: "repeat", label: "Repeats", value: "Doesn't repeat", done: false, current: false },
    ]);
  });

  it("fills in choices and adds Resolve overlap for a clash", () => {
    const rail = scheduleRail({
      order: withClash,
      step: StepKind.When,
      personName: Some("Priya Raman"),
      start,
      repeat: { kind: "repeat", frequency: Frequency.Weekly, interval: 1, end: { kind: "count", count: 8 } },
      clash: Some(EHAB),
      resolution: { kind: "unresolved" },
    });
    expect(rail.map((r) => [r.value, r.done, r.current])).toEqual([
      ["Priya Raman", true, false],
      ["Tuesday, August 18, 2:30 PM", true, true],
      ["Weekly, for 8 sessions", true, false],
      ["Choose a new time for Ehab", false, false],
    ]);
    expect(rail[3]).toMatchObject({ id: "resolve", label: "Resolve overlap" });
  });

  it("marks Repeats done once passed, and names the resolution", () => {
    const input = {
      order: withClash,
      step: StepKind.Resolve,
      personName: Some("Priya Raman"),
      start,
      repeat: { kind: "none" as const },
      clash: Some(EHAB),
    };
    const moved = scheduleRail({ ...input, resolution: { kind: "move", start: fixtureAt("2026-08-18T15:30") } });
    expect(moved[2].done).toBe(true);
    expect(moved[3]).toMatchObject({ value: "Move Ehab to Tue 18, 3:30 PM", done: true, current: true });
    const kept = scheduleRail({ ...input, resolution: { kind: "keep" } });
    expect(kept[3]).toMatchObject({ value: "Keep both at 2:30 PM", done: true });
  });

  it("puts a step that dropped out of the order on the last step", () => {
    const rail = scheduleRail({
      order,
      step: StepKind.Resolve,
      personName: None,
      start: None,
      repeat: { kind: "none" },
      clash: None,
      resolution: { kind: "unresolved" },
    });
    expect(rail.map((r) => r.current)).toEqual([false, false, true]);
  });
});

describe("scheduleHint", () => {
  const ready = { availability: { kind: "loaded" } as const, personName: Some("Priya Raman"), personFixed: false, start: Some(fixtureAt("2026-08-18T14:30")) };

  it("asks for what's missing", () => {
    const missing = "Choose a person, date and time to schedule.";
    expect(scheduleHint({ ...ready, personName: None, clash: None, resolution: { kind: "unresolved" } })).toEqual(Some(missing));
    expect(scheduleHint({ ...ready, start: None, clash: None, resolution: { kind: "unresolved" } })).toEqual(Some(missing));
  });

  it("leaves the person out when there's none to choose", () => {
    const input = { ...ready, personFixed: true, start: None, clash: None, resolution: { kind: "unresolved" } as const };
    expect(scheduleHint(input)).toEqual(Some("Choose a date and time to schedule."));
  });

  it("asks to resolve an unresolved clash", () => {
    expect(scheduleHint({ ...ready, clash: Some(EHAB), resolution: { kind: "unresolved" } })).toEqual(
      Some("Choose a new time for Ehab, or keep both.")
    );
  });

  it("is None once everything is chosen", () => {
    expect(scheduleHint({ ...ready, clash: None, resolution: { kind: "unresolved" } })).toEqual(None);
    expect(scheduleHint({ ...ready, clash: Some(EHAB), resolution: { kind: "keep" } })).toEqual(None);
  });
});
