import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { WeekPanel } from "@/components/ui/dashboard/week-grid/week-panel";
import type { TimezoneDisplayContextValue } from "@/lib/providers/timezone-display-provider";
import { WeekGridStoreProvider } from "@/lib/providers/week-grid-store-provider";
import { None, Some } from "@/types/option";
import { createMockEnrichedSession } from "../../../../test-utils";
import { mockTimezoneDisplay } from "../../../../test-utils/timezone-display";

const CHICAGO = "America/Chicago";
const LISBON = "Europe/Lisbon";
// Tuesday, August 18, 2:00 PM in Chicago.
const NOW = new Date("2026-08-18T19:00:00Z");

const session = (id: string, date: string) =>
  createMockEnrichedSession({ id, date, duration_minutes: 50, topics: Some([]) });
const TUESDAY_EVENING = session("tuesday-evening", "2026-08-19T01:30:00");
const THURSDAY = session("thursday", "2026-08-20T15:00:00");

const h = vi.hoisted(() => ({
  zone: "America/Chicago",
  display: {} as TimezoneDisplayContextValue,
  result: { sessions: [] as EnrichedCoachingSession[], isLoading: false, refetching: false, isError: false, refresh: () => {} },
}));

vi.mock("@/lib/hooks/use-week-sessions", () => ({
  useWeekSessions: () => h.result,
  useAdjacentWeekSessions: (week: { start: { plus: (d: object) => unknown } }) => ({
    sessions: [],
    known: { from: week.start, to: week.start.plus({ weeks: 1 }) },
  }),
}));
vi.mock("@/lib/hooks/use-timezone-display", () => ({ useTimezoneDisplay: () => h.display }));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => h.zone }));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: "coach-1", isACoach: true, canScheduleSessions: true, userSession: { id: "coach-1", timezone: CHICAGO } }),
}));
vi.mock("@/lib/hooks/use-week-edges", () => ({ useWeekEdges: () => ({ hasEarlier: true }) }));
vi.mock("@/lib/hooks/use-last-session", () => ({ useLastSession: () => None }));
vi.mock("@/lib/hooks/use-week-filter", () => ({
  useWeekFilter: () => ({ people: [], grouped: false, selected: None, select: vi.fn(), clear: vi.fn(), load: vi.fn() }),
}));
vi.mock("@/lib/hooks/use-move-session", () => ({ useMoveSession: () => vi.fn() }));
vi.mock("@/lib/hooks/use-media-query", () => ({
  useMediaQuery: (query: string) => Some(query === "(min-width: 1024px)"),
}));
vi.mock("@/components/ui/dashboard/use-session-actions", () => ({
  useSessionActions: () => ({ run: vi.fn(), dialogs: {} }),
}));
vi.mock("@/components/ui/dashboard/session-action-dialogs", () => ({ SessionActionDialogs: () => null }));
vi.mock("@/lib/providers/your-tasks-dialog-store-provider", () => ({
  useYourTasksDialogStore: (select: (s: unknown) => unknown) => select({ openSession: vi.fn() }),
}));

const panelTree = () => (
  <WeekGridStoreProvider>
    <WeekPanel onReschedule={vi.fn()} onSeriesMutated={vi.fn()} onSchedule={vi.fn()} />
  </WeekGridStoreProvider>
);
const region = () => screen.getByRole("region", { name: "This week" });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  h.zone = CHICAGO;
  h.display = mockTimezoneDisplay({});
  h.result = { sessions: [TUESDAY_EVENING, THURSDAY], isLoading: false, refetching: false, isError: false, refresh: vi.fn() };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("WeekPanel time zone chip", () => {
  it("names the display zone in the week's header while the zones differ", () => {
    render(panelTree());
    const header = region().firstElementChild as HTMLElement;
    const chip = within(header).getByRole("button", { name: "Time zone: showing Chicago time" });
    expect(chip).toHaveTextContent("Showing Chicago time");
    expect(chip).toHaveClass("self-start", "lg:self-center");
  });
});

/** The display zone moves to Lisbon, and the week refetches with Chicago's sessions kept up. */
function switchToLisbonWhileLoading(rerender: (ui: ReturnType<typeof panelTree>) => void) {
  h.zone = LISBON;
  h.display = mockTimezoneDisplay({ displayZone: LISBON, overrideActive: true });
  h.result = { ...h.result, isLoading: true, refetching: true };
  rerender(panelTree());
}

describe("WeekPanel switching zones", () => {
  it("keeps the cards up, and the panel not busy, while the new zone's week loads", () => {
    const { rerender } = render(panelTree());
    expect(screen.getByTestId("session-card-tuesday-evening")).toBeInTheDocument();
    switchToLisbonWhileLoading(rerender);
    expect(screen.getByTestId("session-card-tuesday-evening")).toBeInTheDocument();
    expect(screen.getByTestId("session-card-thursday")).toBeInTheDocument();
    expect(region()).toHaveAttribute("aria-busy", "false");
    expect(screen.getByTestId("week-days").className).not.toMatch(/animate-week-enter/);
  });
});

describe("WeekPanel switching zones on an empty week", () => {
  it("keeps the empty week up, without a loading state", () => {
    h.result = { ...h.result, sessions: [] };
    const { rerender } = render(panelTree());
    expect(region()).toHaveTextContent("0 sessions");
    switchToLisbonWhileLoading(rerender);
    expect(region()).toHaveAttribute("aria-busy", "false");
    expect(region()).toHaveTextContent("0 sessions");
    expect(screen.getByText("No sessions today")).toBeInTheDocument();
  });
});

