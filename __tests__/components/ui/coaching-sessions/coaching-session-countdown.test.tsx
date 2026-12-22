import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DateTime } from "ts-luxon";
import { None } from "@/types/option";
import { Some } from "@/types/option";
import type { CountdownState } from "@/lib/coaching-session-countdown";
import { CoachingSessionCountdown } from "@/components/ui/coaching-sessions/coaching-session-countdown";
import { CoachingSessionProgressLine } from "@/components/ui/coaching-sessions/coaching-session-progress-line";
import { CoachingSessionTitle } from "@/components/ui/coaching-sessions/coaching-session-title";
import { RelationshipKind } from "@/types/coaching-relationship";
import { mockParticipants } from "../../../test-utils";

// The session runs 15:00 to 16:00 UTC (9:00 to 10:00 AM in Chicago).
const SESSION_DATE = "2026-12-03T15:00:00";
const at = (iso: string) => DateTime.fromISO(iso, { zone: "utc" });

let countdown: { state: CountdownState; now: DateTime } = { state: { kind: "idle" }, now: at("2026-12-03T12:00:00") };
let sessionLoaded = true;
let cancelled = false;

vi.mock("@/lib/contexts/coaching-session-countdown-context", () => ({
  useCoachingSessionCountdown: () => countdown,
}));

vi.mock("@/lib/contexts/coaching-session-cancelled-context", () => ({
  useIsCoachingSessionCancelled: () => cancelled,
}));

vi.mock("@/lib/hooks/use-media-query", () => ({ useMediaQuery: () => Some(true) }));

vi.mock("@/lib/toast", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

vi.mock("@/lib/hooks/use-current-coaching-session", () => ({
  useCurrentCoachingSession: vi.fn(() => ({
    currentCoachingSessionId: "session-1",
    currentCoachingSession: {
      id: "session-1",
      coaching_relationship_id: "rel-1",
      date: SESSION_DATE,
      duration_minutes: 60,
      title: None,
    },
    get loadedCoachingSession() {
      return sessionLoaded ? Some(this.currentCoachingSession) : None;
    },
    isLoading: false,
    isError: false,
    refresh: vi.fn(),
  })),
}));

vi.mock("@/lib/hooks/use-current-coaching-relationship", () => ({
  useCurrentCoachingRelationship: vi.fn(() => ({
    currentCoachingRelationshipId: "rel-1",
    currentCoachingRelationship: {
      id: "rel-1",
      coach_id: "coach-1",
      coachee_id: "coachee-1",
      organization_id: "org-1",
      participants: mockParticipants("coach-1", "coachee-1", RelationshipKind.Coaching, {
        coach: { first_name: "Jordan", last_name: "Smith" },
        coachee: { first_name: "Alex", last_name: "Chen" },
      }),
    },
    isLoading: false,
    isError: false,
    setCurrentCoachingRelationshipId: vi.fn(),
    refresh: vi.fn(),
  })),
}));

vi.mock("@/lib/api/goals", () => ({
  useGoalsBySession: vi.fn(() => ({ goals: [], isLoading: false, isError: false, refresh: vi.fn() })),
}));

vi.mock("@/lib/api/coaching-session-topics", () => ({
  useCoachingSessionTopicList: vi.fn(() => ({ topics: [], isLoading: false, isError: false, refresh: vi.fn() })),
}));

vi.mock("@/lib/api/coaching-sessions", () => ({ CoachingSessionApi: { updateTitle: vi.fn() } }));

vi.mock("@/components/ui/coaching-sessions/editor-cache-context", () => ({
  useEditorCache: vi.fn(() => ({
    presenceState: { users: new Map(), currentUser: null, isLoading: false },
  })),
}));

vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: vi.fn((selector: (state: { userSession: { id: string; timezone: string } }) => unknown) =>
    selector({ userSession: { id: "coach-1", timezone: "America/Chicago" } })
  ),
}));

const RUNNING: CountdownState = { kind: "running", minutesLeft: 30, elapsed: 0.5, minutesIn: 30 };
const OVER: CountdownState = { kind: "over", minutes: 5 };
const UPCOMING: CountdownState = { kind: "upcoming", minutes: 10 };
const IDLE: CountdownState = { kind: "idle" };
const ENDED_AT = DateTime.fromISO("2026-12-03T15:50:00Z");
const ENDED_EARLY: CountdownState = { kind: "endedEarly", minutes: 10, elapsed: 0.8, endedAt: ENDED_AT };
const ENDED_OVER: CountdownState = { kind: "endedOver", minutes: 12, endedAt: ENDED_AT };
const HELD: CountdownState = { kind: "held" };


/** The date and time on the meta line; the clock time and its chip are one piece inside it. */
const timingRow = () => screen.getByText(/^at 9:00 AM/).parentElement as HTMLElement;
describe("CoachingSessionCountdown", () => {
  it.each([
    ["idle", IDLE],
    ["held", HELD],
  ])("renders nothing when %s", (_, state) => {
    const { container } = render(<CoachingSessionCountdown state={state} />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ["upcoming", UPCOMING, "Starts in 10 min"],
    ["running", RUNNING, "30 min left"],
    ["over", OVER, "5 min over"],
    ["ended early", ENDED_EARLY, "Ended 10 min early"],
    ["ended over", ENDED_OVER, "Ended 12 min over"],
  ])("labels %s as a quiet timer", (_, state, label) => {
    render(<CoachingSessionCountdown state={state} />);
    const timer = screen.getByRole("timer");
    expect(timer).toHaveTextContent(label);
    expect(timer).toHaveAttribute("aria-live", "off");
    expect(timer).toHaveClass("tabular-nums");
  });

  it("shows the live dot while running and in overtime, hidden from screen readers", () => {
    for (const state of [RUNNING, OVER]) {
      const { container, unmount } = render(<CoachingSessionCountdown state={state} />);
      const dot = container.querySelector(".animate-live-pulse");
      expect(dot).not.toBeNull();
      expect(dot).toHaveClass("bg-brand");
      expect(dot).toHaveAttribute("aria-hidden", "true");
      unmount();
    }
  });

  it.each([
    ["before the start", UPCOMING],
    ["once the call ended early", ENDED_EARLY],
    ["once the call ended over", ENDED_OVER],
  ])("has no live dot %s", (_, state) => {
    const { container } = render(<CoachingSessionCountdown state={state} />);
    expect(container.querySelector(".animate-live-pulse")).toBeNull();
  });

  it.each([
    [OVER, true],
    [ENDED_OVER, true],
    [RUNNING, false],
    [ENDED_EARLY, false],
  ])("uses the warning color only for overtime: %o", (state, warns) => {
    render(<CoachingSessionCountdown state={state} />);
    expect(screen.getByRole("timer").classList.contains("text-warning-text")).toBe(warns);
  });
});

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

describe("CoachingSessionTitle meta line", () => {
  const metaLine = () => screen.getByText("Jordan Smith").closest("p") as HTMLElement;
  const show = (state: CountdownState, nowIso: string) => {
    countdown = { state, now: at(nowIso) };
    render(<CoachingSessionTitle />);
  };

  beforeEach(() => {
    countdown = { state: IDLE, now: at("2026-12-03T12:00:00") };
    sessionLoaded = true;
  });

  it("says Today, with no countdown, long before the start", () => {
    show(IDLE, "2026-12-03T12:00:00");
    expect(metaLine()).toHaveTextContent(/Today, Dec 3 at 9:00 AM/);
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("keeps Today beside the countdown to the start", () => {
    show(UPCOMING, "2026-12-03T14:50:00");
    expect(metaLine()).toHaveTextContent(/Today, Dec 3 at 9:00 AM/);
    expect(screen.getByRole("timer")).toHaveTextContent("Starts in 10 min");
  });

  it("keeps Today and the date while running", () => {
    show(RUNNING, "2026-12-03T15:30:00");
    expect(timingRow()).toHaveTextContent(/^Today, Dec 3 at 9:00 AM/);
    expect(metaLine()).not.toHaveTextContent(/Scheduled for|Held/);
    expect(screen.getByRole("timer")).toHaveTextContent("30 min left");
  });

  it("keeps Today and the date in overtime", () => {
    show(OVER, "2026-12-03T16:05:00");
    expect(timingRow()).toHaveTextContent(/^Today, Dec 3 at 9:00 AM/);
    expect(metaLine()).not.toHaveTextContent(/Scheduled for|Held/);
    expect(screen.getByRole("timer")).toHaveTextContent("5 min over");
  });

  it("says Held, with no countdown, after the end", () => {
    show(IDLE, "2026-12-03T16:05:00");
    expect(metaLine()).toHaveTextContent(/Held Dec 3 at 9:00 AM/);
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("reads Today, with no countdown, when idle inside the window", () => {
    show(IDLE, "2026-12-03T15:30:00");
    expect(timingRow()).toHaveTextContent(/^Today, Dec 3 at 9:00 AM/);
    expect(metaLine()).not.toHaveTextContent(/Scheduled for|Held/);
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("hides every · separator on phones so none dangles at a line end", () => {
    show(RUNNING, "2026-12-03T15:30:00");
    const dots = Array.from(metaLine().querySelectorAll("span")).filter((s) => s.textContent === "·");
    expect(dots).toHaveLength(2);
    for (const dot of dots) {
      expect(dot).toHaveClass("hidden", "sm:inline");
      expect(dot).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("puts the date and the countdown on their own lines on phones", () => {
    show(RUNNING, "2026-12-03T15:30:00");
    const date = timingRow();
    expect(date).toHaveClass("basis-full", "sm:basis-auto");
    expect(screen.getByRole("timer").parentElement).toHaveClass("basis-full", "sm:basis-auto");
  });

  it("shows only the names while the session loads", () => {
    sessionLoaded = false;
    show(IDLE, "2026-12-03T12:00:00");
    expect(metaLine()).toHaveTextContent(/Jordan Smith/);
    expect(metaLine()).toHaveTextContent(/Alex Chen/);
    expect(metaLine()).not.toHaveTextContent(/Scheduled for|Today|Dec 3 at 9:00 AM|·/);
    expect(screen.queryByRole("timer")).toBeNull();
  });
});

describe("CoachingSessionTitle meta line timing row on phones", () => {
  const metaLine = () => screen.getByText("Jordan Smith").closest("p") as HTMLElement;
  const placeholder = () => metaLine().querySelector("[data-session-timing-placeholder]");

  beforeEach(() => {
    countdown = { state: IDLE, now: at("2026-12-03T12:00:00") };
  });

  afterEach(() => {
    sessionLoaded = true;
  });

  it("holds the row below sm while the session loads, then swaps in the real row", () => {
    sessionLoaded = false;
    const { rerender } = render(<CoachingSessionTitle />);
    expect(placeholder()).toHaveClass("min-h-5", "basis-full", "sm:hidden");
    expect(placeholder()).toHaveAttribute("aria-hidden", "true");
    expect(placeholder()).toBeEmptyDOMElement();
    expect(metaLine()).not.toHaveTextContent("·");

    sessionLoaded = true;
    rerender(<CoachingSessionTitle />);
    expect(placeholder()).toBeNull();
    expect(timingRow()).toHaveClass("basis-full", "sm:basis-auto");
    expect(Array.from(metaLine().querySelectorAll("span")).filter((s) => s.textContent === "·")).toHaveLength(1);
  });
});

describe("CoachingSessionTitle meta line for a canceled session", () => {
  const metaLine = () => screen.getByText("Jordan Smith").closest("p") as HTMLElement;

  beforeEach(() => {
    sessionLoaded = true;
    cancelled = true;
  });

  afterEach(() => {
    cancelled = false;
  });

  it.each([
    ["after the end", "2026-12-03T16:05:00"],
    ["before the start", "2026-12-03T12:00:00"],
  ])("shows the bare date %s", (_, nowIso) => {
    countdown = { state: IDLE, now: at(nowIso) };
    render(<CoachingSessionTitle />);
    expect(metaLine()).toHaveTextContent(/Dec 3 at 9:00 AM/);
    expect(metaLine()).not.toHaveTextContent(/Today|Scheduled for|Held/);
  });
});
