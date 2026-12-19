import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RepeatStep } from "@/components/ui/new-session/repeat-step";
import type { RepeatModel } from "@/lib/new-session-dialog-model";
import type { TimezoneDisplayContextValue } from "@/lib/providers/timezone-display-provider";
import { type Option, None, Some } from "@/types/option";
import { Frequency, Weekday } from "@/types/recurrence";
import { mockTimezoneDisplay } from "../../../test-utils/timezone-display";

const h = vi.hoisted(() => ({ display: {} as TimezoneDisplayContextValue }));

vi.mock("@/lib/hooks/use-timezone-display", () => ({ useTimezoneDisplay: () => h.display }));

const WEEKLY: RepeatModel["repeat"] = { kind: "repeat", frequency: Frequency.Weekly, interval: 1, end: { kind: "count", count: 6 } };
const NOTE = "Keeps its time in Chicago time";

function renderStep(repeat: RepeatModel["repeat"], overrideActive: boolean, keepsTimeIn: Option<string> = Some("America/Chicago")) {
  h.display = mockTimezoneDisplay({ overrideActive, displayZone: overrideActive ? "Europe/Lisbon" : "America/Chicago" });
  const model = {
    repeat,
    optional: true,
    locked: false,
    byWeekdays: [Weekday.Tue],
    lockedWeekday: Weekday.Tue,
    defaultEnd: { count: 6, until: "2027-01-03" },
    seriesCadence: None,
    error: None,
    lastSession: None,
    keepsTimeIn,
    onRepeatChange: vi.fn(),
    onWeekdaysChange: vi.fn(),
    onEndChange: vi.fn(),
  } as RepeatModel;
  render(<RepeatStep {...model} />);
}

describe("Repeat step: the profile zone note", () => {
  it("says a weekly repeat keeps its time in the profile zone while the override is active", () => {
    renderStep(WEEKLY, true);
    const note = screen.getByText(NOTE);
    const chips = screen.getByRole("button", { name: "Doesn't repeat" }).parentElement as HTMLElement;
    expect(chips).toContainElement(note);
  });

  it.each([
    ["with Doesn't repeat", { kind: "none" } as RepeatModel["repeat"], true],
    ["without the override", WEEKLY, false],
  ])("says nothing %s", (_, repeat, overrideActive) => {
    renderStep(repeat, overrideActive);
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it("says nothing when the series being edited keeps its time in another zone", () => {
    renderStep(WEEKLY, true, None);
    expect(screen.queryByText(/Keeps its time/)).not.toBeInTheDocument();
  });
});
