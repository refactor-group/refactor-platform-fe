import { render } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { DateTime } from "ts-luxon";
import type { CountdownState } from "@/lib/coaching-session-countdown";
import { CoachingSessionProgressLine } from "@/components/ui/coaching-sessions/coaching-session-progress-line";

const RUNNING: CountdownState = { kind: "running", minutesLeft: 30, elapsed: 0.5, minutesIn: 30 };
const OVER: CountdownState = { kind: "over", minutes: 5 };
const UPCOMING: CountdownState = { kind: "upcoming", minutes: 10 };
const IDLE: CountdownState = { kind: "idle" };
const ENDED_AT = DateTime.fromISO("2026-12-03T15:50:00Z");
const ENDED_EARLY: CountdownState = { kind: "endedEarly", minutes: 10, elapsed: 0.8, endedAt: ENDED_AT };
const ENDED_OVER: CountdownState = { kind: "endedOver", minutes: 12, endedAt: ENDED_AT };
const HELD: CountdownState = { kind: "held", endedAt: ENDED_AT };

describe("CoachingSessionProgressLine", () => {
  const fillOf = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-countdown-fill]");

  it("always draws the divider", () => {
    for (const state of [IDLE, UPCOMING, RUNNING, OVER, ENDED_EARLY, ENDED_OVER, HELD]) {
      const { container, unmount } = render(<CoachingSessionProgressLine state={state} />);
      expect(container.querySelector('[data-orientation="horizontal"]')).not.toBeNull();
      unmount();
    }
  });

  it.each([
    ["idle", IDLE],
    ["upcoming", UPCOMING],
    ["held", HELD],
  ])("has no fill when %s", (_, state) => {
    const { container } = render(<CoachingSessionProgressLine state={state} />);
    expect(fillOf(container)).toBeNull();
  });

  it.each([
    ["while running", RUNNING, "50%"],
    ["frozen at an early end", ENDED_EARLY, "80%"],
  ])("fills to the elapsed share in the accent color %s", (_, state, width) => {
    const { container } = render(<CoachingSessionProgressLine state={state} />);
    const fill = fillOf(container);
    expect(fill).toHaveClass("bg-brand");
    expect(fill).toHaveAttribute("aria-hidden", "true");
    expect(fill?.style.width).toBe(width);
  });

  it.each([
    ["in overtime", OVER],
    ["frozen after overtime", ENDED_OVER],
  ])("fills the full width in the warning color %s", (_, state) => {
    const { container } = render(<CoachingSessionProgressLine state={state} />);
    const fill = fillOf(container);
    expect(fill).toHaveClass("bg-warning");
    expect(fill?.style.width).toBe("100%");
  });
});
