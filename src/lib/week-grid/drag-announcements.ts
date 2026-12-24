import type { DateTime } from "ts-luxon";
import { timeOfDay } from "@/lib/session-window";
import type { CardView } from "@/lib/week-grid/card";
import type { DaySlot, DropOutcome, DropTarget } from "@/lib/week-grid/slots";
import { type Option, None, Some } from "@/types/option";

export const CANCELLED_LINE = "Move cancelled.";

const dayTime = (start: DateTime) => `${start.toFormat("cccc")} ${timeOfDay(start)}`;

export function pickedUpLine(view: Pick<CardView, "name" | "start">): string {
  return `Picked up ${view.name}'s session at ${timeOfDay(view.start)}.`;
}

export function overLine(target: Option<DropTarget>): Option<string> {
  if (target.none) return None;
  if (target.val.kind === "day") return Some(`${target.val.day.toFormat("cccc")}.`);
  const { start, state, unknownLine } = target.val.slot;
  const unknown = unknownLine.some ? ` ${unknownLine.val}` : "";
  switch (state.kind) {
    case "free":
      return Some(`${dayTime(start)}${unknownLine.some ? "" : ", free"}.${unknown}`);
    case "taken":
      return Some(`${dayTime(start)}, taken by ${state.holder}.${unknown}`);
    // Reached only when a held time turns out to be busy; otherwise it's never a target.
    case "busy":
      return Some(`${dayTime(start)}, busy.`);
    case "current":
    case "past":
      return Some(`${start.toFormat("cccc")}.`);
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled slot state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** The held slot again, when its line has changed since dnd-kit announced it, as once a calendar is read. */
export function changedLine(announced: Option<DropTarget>, now: Option<DaySlot>): Option<string> {
  if (now.none || announced.none || announced.val.kind !== "slot") return None;
  const before = announced.val.slot.unknownLine;
  const { unknownLine: line } = now.val;
  const same = before.some === line.some && (before.none || line.none || before.val === line.val);
  return same ? None : overLine(Some({ kind: "slot", slot: now.val }));
}

/** The first over after a pick-up also carries the pick-up line, since the live region keeps only its last message. */
export function overAnnouncement(pickup: Option<string>, target: Option<DropTarget>): Option<string> {
  const line = overLine(target);
  if (pickup.none) return line;
  return Some(line.some ? `${pickup.val} ${line.val}` : pickup.val);
}

export function droppedLine(outcome: DropOutcome): string {
  switch (outcome.kind) {
    case "move":
      return `Moved to ${dayTime(outcome.start)}.`;
    case "resolve":
      return "That time is taken. Opening reschedule.";
    case "ignore":
      return "Not moved.";
    default: {
      const _exhaustive: never = outcome;
      throw new Error(`Unhandled drop outcome: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
