import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { WeekPanel } from "@/components/ui/dashboard/week-grid/week-panel";
import type { TimezoneDisplayContextValue } from "@/lib/providers/timezone-display-provider";
import { WeekGridStoreProvider } from "@/lib/providers/week-grid-store-provider";
import { None, Some } from "@/types/option";
import { createMockEnrichedSession } from "../../../../test-utils";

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

function display(overrides: Partial<TimezoneDisplayContextValue>): TimezoneDisplayContextValue {
  return {
    displayZone: CHICAGO,
    profileZone: CHICAGO,
    browserZone: Some(LISBON),
    differ: true,
    overrideActive: false,
    answered: [],
    showBrowserZone: vi.fn(),
    showProfileZone: vi.fn(),
    markAnswered: vi.fn(),
    ...overrides,
  };
}

const panelTree = () => (
  <WeekGridStoreProvider>
    <WeekPanel onReschedule={vi.fn()} onSeriesMutated={vi.fn()} onSchedule={vi.fn()} />
  </WeekGridStoreProvider>
);
const region = () => screen.getByRole("region", { name: "This week" });

/** The header's markup, with React's generated title id swapped for a fixed one. */
function headerMarkup(): string {
  const section = region();
  const titleId = section.getAttribute("aria-labelledby") ?? "";
  return (section.firstElementChild?.outerHTML ?? "").replaceAll(titleId, "TITLE_ID");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  h.zone = CHICAGO;
  h.display = display({});
  h.result = { sessions: [TUESDAY_EVENING, THURSDAY], isLoading: false, refetching: false, isError: false, refresh: vi.fn() };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("WeekPanel time zone chip", () => {
  it("leaves the header exactly as it was while the zones match", () => {
    h.display = display({ differ: false, browserZone: Some(CHICAGO) });
    render(panelTree());
    expect(screen.queryByRole("button", { name: /Time zone: showing/ })).not.toBeInTheDocument();
    expect(headerMarkup()).toBe(HEADER_BEFORE_THE_CHIP);
  });

  it("names the display zone in the week's header while the zones differ", () => {
    render(panelTree());
    const header = region().firstElementChild as HTMLElement;
    const chip = within(header).getByRole("button", { name: "Time zone: showing Chicago time" });
    expect(chip).toHaveTextContent("Showing Chicago time");
    expect(chip).toHaveClass("self-start", "lg:self-center");
  });
});

describe("WeekPanel switching zones", () => {
  it("keeps the cards up, and the panel not busy, while the new zone's week loads", () => {
    const { rerender } = render(panelTree());
    expect(screen.getByTestId("session-card-tuesday-evening")).toBeInTheDocument();
    h.zone = LISBON;
    h.display = display({ displayZone: LISBON, overrideActive: true });
    h.result = { ...h.result, isLoading: true, refetching: true };
    rerender(panelTree());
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
    h.zone = LISBON;
    h.display = display({ displayZone: LISBON, overrideActive: true });
    h.result = { ...h.result, isLoading: true, refetching: true };
    rerender(panelTree());
    expect(region()).toHaveAttribute("aria-busy", "false");
    expect(region()).toHaveTextContent("0 sessions");
    expect(screen.getByText("No sessions today")).toBeInTheDocument();
  });

  it("shows the loading state while a week loads for the first time", () => {
    h.result = { ...h.result, sessions: [], isLoading: true };
    render(panelTree());
    expect(region()).toHaveAttribute("aria-busy", "true");
  });
});

// The header as rendered before the chip existed, captured from the unmodified component.
const HEADER_BEFORE_THE_CHIP = `<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-4"><div><div class="flex flex-col gap-x-3 lg:flex-row lg:flex-wrap lg:items-baseline lg:gap-y-3"><h2 id="TITLE_ID" class="text-section font-normal">This week</h2><span class="text-card-title tabular-nums text-ink-2">Aug 17 – 23, 2026</span></div><div class="mt-1 flex flex-wrap items-center gap-2"><p class="text-sm tabular-nums text-muted-foreground">2 sessions · 1 today</p></div></div><div class="flex w-full items-center gap-2 lg:w-auto lg:flex-wrap lg:gap-4"><button class="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium ring-offset-background transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&amp;_svg]:pointer-events-none [&amp;_svg]:size-4 [&amp;_svg]:shrink-0 bg-fill text-foreground hover:bg-fill-hover h-9 relative w-9 max-w-[240px] px-0 text-[13px] lg:w-auto lg:px-3.5" type="button" aria-haspopup="dialog" aria-expanded="false" data-state="closed"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-list-filter" aria-hidden="true"><path d="M3 6h18"></path><path d="M7 12h10"></path><path d="M10 18h4"></path></svg><span class="sr-only truncate lg:not-sr-only">All sessions</span><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-down hidden text-faint lg:block" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg></button><div class="flex items-center gap-2"><button class="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-item font-medium ring-offset-background transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&amp;_svg]:pointer-events-none [&amp;_svg]:shrink-0 bg-fill hover:bg-fill-hover h-9 w-9 text-ink-2 [&amp;_svg]:size-[15px]" aria-label="Previous week"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-left" aria-hidden="true"><path d="m15 18-6-6 6-6"></path></svg></button><button class="items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium ring-offset-background transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none [&amp;_svg]:pointer-events-none [&amp;_svg]:size-4 [&amp;_svg]:shrink-0 bg-fill text-foreground hover:bg-fill-hover h-9 px-3.5 hidden text-[13px] disabled:text-faint disabled:opacity-100 lg:inline-flex" disabled="">This week</button><button class="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-item font-medium ring-offset-background transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none [&amp;_svg]:pointer-events-none [&amp;_svg]:shrink-0 bg-fill hover:bg-fill-hover h-9 w-9 text-ink-2 [&amp;_svg]:size-[15px] disabled:text-faint disabled:opacity-100 lg:hidden" aria-label="Back to current week" disabled=""><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-house" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"></path><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg></button><button class="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-item font-medium ring-offset-background transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&amp;_svg]:pointer-events-none [&amp;_svg]:shrink-0 bg-fill hover:bg-fill-hover h-9 w-9 text-ink-2 [&amp;_svg]:size-[15px]" aria-label="Next week"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-right" aria-hidden="true"><path d="m9 18 6-6-6-6"></path></svg></button></div><button class="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium ring-offset-background transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none [&amp;_svg]:pointer-events-none [&amp;_svg]:size-4 [&amp;_svg]:shrink-0 text-primary-foreground disabled:bg-primary-disabled disabled:opacity-100 h-9 ml-auto w-9 bg-brand px-0 text-[13px] hover:bg-brand/90 lg:ml-0 lg:w-auto lg:px-4"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-plus" aria-hidden="true"><path d="M5 12h14"></path><path d="M12 5v14"></path></svg><span class="sr-only lg:not-sr-only">Schedule session</span></button></div></div>`;
