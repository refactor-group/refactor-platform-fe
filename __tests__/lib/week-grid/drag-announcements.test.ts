import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { CANCELLED_LINE, changedLine, droppedLine, overAnnouncement, overLine, pickedUpLine } from "@/lib/week-grid/drag-announcements";
import type { DaySlot, DropTarget } from "@/lib/week-grid/slots";
import { type Option, None, Some } from "@/types/option";

const at = (iso: string) => DateTime.fromISO(iso, { zone: "America/Chicago" });
const FRIDAY_10 = at("2026-10-23T10:00");
const slot = (state: DaySlot["state"], line: Option<string> = None): DropTarget => ({
  kind: "slot",
  slot: { start: FRIDAY_10, state, unknownLine: line },
});
const day: DropTarget = { kind: "day", day: at("2026-10-23T00:00") };

describe("drag announcements", () => {
  it("names the picked-up session", () => {
    expect(pickedUpLine({ name: "Jane Smith", start: at("2026-10-22T10:00") })).toBe("Picked up Jane Smith's session at 10:00 AM.");
  });

  it("reads free and taken slots, and days", () => {
    expect(overLine(Some(slot({ kind: "free" })))).toEqual(Some("Friday 10:00 AM, free."));
    expect(overLine(Some(slot({ kind: "taken", holder: "Priya" })))).toEqual(Some("Friday 10:00 AM, taken by Priya."));
    expect(overLine(Some(slot({ kind: "busy" })))).toEqual(Some("Friday 10:00 AM, busy."));
    expect(overLine(Some(day))).toEqual(Some("Friday."));
    expect(overLine(None)).toEqual(None);
  });

  it("never calls a time free while the other person's calendar isn't known", () => {
    const line = Some("Couldn't check Ehab's calendar.");
    expect(overLine(Some(slot({ kind: "free" }, line)))).toEqual(Some("Friday 10:00 AM. Couldn't check Ehab's calendar."));
    expect(overLine(Some(slot({ kind: "taken", holder: "Priya" }, line)))).toEqual(
      Some("Friday 10:00 AM, taken by Priya. Couldn't check Ehab's calendar.")
    );
  });

  it("reads the held time again only when what's known of it changes", () => {
    const held = (line: Option<string>) => slot({ kind: "free" }, line);
    const now = (line: Option<string>): Option<DaySlot> =>
      Some({ start: FRIDAY_10, state: { kind: "free" }, unknownLine: line });
    const checking = Some("Checking Ehab's calendar…");
    const failed = Some("Couldn't check Ehab's calendar.");
    expect(changedLine(Some(held(checking)), now(failed))).toEqual(Some("Friday 10:00 AM. Couldn't check Ehab's calendar."));
    expect(changedLine(Some(held(checking)), now(None))).toEqual(Some("Friday 10:00 AM, free."));
    expect(changedLine(Some(held(checking)), Some({ start: FRIDAY_10, state: { kind: "busy" }, unknownLine: None }))).toEqual(
      Some("Friday 10:00 AM, busy.")
    );
    expect(changedLine(Some(held(failed)), now(failed))).toEqual(None);
    expect(changedLine(Some(held(None)), now(None))).toEqual(None);
    expect(changedLine(Some(day), None)).toEqual(None);
  });

  it("leads the first over with the pick-up line", () => {
    const pickup = Some("Picked up Jane Smith's session at 10:00 AM.");
    expect(overAnnouncement(pickup, Some(slot({ kind: "free" })))).toEqual(
      Some("Picked up Jane Smith's session at 10:00 AM. Friday 10:00 AM, free.")
    );
    expect(overAnnouncement(pickup, None)).toEqual(pickup);
    expect(overAnnouncement(None, Some(day))).toEqual(Some("Friday."));
  });

  it("says what a drop did", () => {
    expect(droppedLine({ kind: "move", start: FRIDAY_10 })).toBe("Moved to Friday 10:00 AM.");
    expect(droppedLine({ kind: "resolve", start: FRIDAY_10 })).toBe("That time is taken. Opening reschedule.");
    expect(droppedLine({ kind: "ignore" })).toBe("Not moved.");
    expect(CANCELLED_LINE).toBe("Move cancelled.");
  });
});
