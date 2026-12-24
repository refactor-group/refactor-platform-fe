import { DateTime } from "ts-luxon";
import { describe, expect, it, vi } from "vitest";
import type { ScheduleRailItem } from "@/lib/schedule-draft";
import { StepKind } from "@/lib/scheduling";
import { pickedTimeSummary, sheetSummary } from "@/lib/sheet-summary";
import { None, Some } from "@/types/option";
import { Frequency } from "@/types/recurrence";

const START = DateTime.fromISO("2027-01-12T10:00", { zone: "America/Chicago" });
const step = (id: StepKind, value: string, done = true): ScheduleRailItem => ({ id, label: id, value, done, current: false });
const WHEN = step(StepKind.When, "Tuesday, January 12, 10:00 AM");
const WEEKLY = { kind: "repeat", frequency: Frequency.Weekly, interval: 1, end: { kind: "count", count: 8 } } as const;

const base = {
  day: Some(START.startOf("day")),
  start: Some(START),
  minutes: 45,
  repeat: { kind: "none" } as const,
  unmoved: false,
  onEdit: vi.fn(),
};
const texts = (lines: ReturnType<typeof sheetSummary>) => lines.map((parts) => parts.map((p) => p.text));

describe("sheetSummary", () => {
  it("shows who and how long, then when and how often", () => {
    const steps = [step(StepKind.Who, "Caleb Ray"), WHEN, step(StepKind.Repeat, "Weekly, for 8 sessions")];
    expect(texts(sheetSummary({ ...base, steps, repeat: WEEKLY }))).toEqual([
      ["Caleb Ray", "45 min"],
      ["Tue, Jan 12 at 10:00 AM", "Weekly"],
    ]);
  });

  it("asks for what isn't chosen, and leaves the length out until someone is", () => {
    const steps = [step(StepKind.Who, "Choose a person", false), step(StepKind.When, "", false)];
    const lines = sheetSummary({ ...base, steps, day: None, start: None });
    expect(texts(lines)).toEqual([["Choose a person"], ["Choose a date and time"]]);
    expect(lines.flat().some((p) => p.chosen)).toBe(false);
  });

  it("starts with the time for a move, and gives an overlap its own line", () => {
    const steps = [WHEN, step(StepKind.AppliesTo, "This session only"), step(StepKind.Resolve, "Keep both at 10:00 AM")];
    expect(texts(sheetSummary({ ...base, steps }))).toEqual([
      ["Tue, Jan 12 at 10:00 AM", "45 min"],
      ["This session only"],
      ["Keep both at 10:00 AM"],
    ]);
  });

  it("doesn't show a move's current time as its new one", () => {
    expect(texts(sheetSummary({ ...base, steps: [WHEN], unmoved: true }))).toEqual([["No new time yet", "45 min"]]);
  });

  it("goes to a part's step, and to When for the length", () => {
    const onEdit = vi.fn();
    const [[who, length]] = sheetSummary({ ...base, steps: [step(StepKind.Who, "Caleb Ray"), WHEN], onEdit });
    for (const part of [who, length]) if (part.onEdit.some) part.onEdit.val();
    expect(onEdit.mock.calls).toEqual([[StepKind.Who], [StepKind.When]]);
  });
});

describe("pickedTimeSummary", () => {
  it.each([
    ["nothing", None, None, "Choose a date and time", false],
    ["only a day", base.day, None, "Tue, Jan 12, choose a time", false],
    ["a day and time", base.day, base.start, "Tue, Jan 12 at 10:00 AM", true],
  ])("reads %s", (_, day, start, text, chosen) => {
    expect(pickedTimeSummary({ day, start })[0][0]).toMatchObject({ text, chosen, onEdit: None });
  });
});
