import type { DateTime } from "ts-luxon";
import type { SummaryPart } from "@/components/ui/step-summary";
import type { ScheduleRailItem } from "@/lib/schedule-draft";
import { type RepeatChoice, StepKind } from "@/lib/scheduling";
import { durationText, rhythmLabel } from "@/lib/scheduling-copy";
import { timeOfDay, weekdayDate } from "@/lib/session-window";
import { type Option, None, Some } from "@/types/option";

interface PickedTime {
  day: Option<DateTime>;
  start: Option<DateTime>;
}

/** The picked time, or what's left to choose. */
export function pickedTimeText({ day, start }: PickedTime): string {
  if (start.some) return `${weekdayDate(start.val)} at ${timeOfDay(start.val)}`;
  return day.some ? `${weekdayDate(day.val)}, choose a time` : "Choose a date and time";
}

/** A one-step dialog's summary: the time being asked for. */
export function pickedTimeSummary(picked: PickedTime): SummaryPart[][] {
  const text = pickedTimeText(picked);
  return [[{ id: "when", label: "When", text, chosen: picked.start.some, current: false, onEdit: None }]];
}

interface SheetSummaryInput extends PickedTime {
  steps: ScheduleRailItem[];
  minutes: number;
  repeat: RepeatChoice;
  /** Moving a session that's still at its current time. */
  unmoved: boolean;
  onEdit: (step: StepKind) => void;
}

/** The phone's version of the rail: who and how long, then when and how often, then any overlap. */
export function sheetSummary({ steps, minutes, repeat, unmoved, onEdit, ...picked }: SheetSummaryInput): SummaryPart[][] {
  const textFor = (kind: StepKind, value: string): string => {
    if (kind === StepKind.Repeat) return rhythmLabel(repeat);
    if (kind !== StepKind.When) return value;
    return unmoved ? "No new time yet" : pickedTimeText(picked);
  };
  const part = (kind: StepKind): SummaryPart[] =>
    steps
      .filter(({ id }) => id === kind)
      .map(({ label, value, done, current }) => ({
        id: kind,
        label,
        text: textFor(kind, value),
        chosen: done,
        current,
        onEdit: Some(() => onEdit(kind)),
      }));
  const length: SummaryPart = {
    id: "length",
    label: "Length",
    text: durationText(minutes),
    chosen: true,
    current: false,
    onEdit: Some(() => onEdit(StepKind.When)),
  };
  const who = part(StepKind.Who);
  const when = part(StepKind.When);
  const repeats = [...part(StepKind.AppliesTo), ...part(StepKind.Repeat)];
  const lines =
    who.length > 0
      ? [who[0].chosen ? [...who, length] : who, [...when, ...repeats]]
      : [[...when, length], repeats];
  return [...lines, part(StepKind.Resolve)].filter((line) => line.length > 0);
}
