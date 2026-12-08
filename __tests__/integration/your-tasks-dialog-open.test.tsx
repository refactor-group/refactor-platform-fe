import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DateTime } from "ts-luxon";
import { YourTasksCards } from "@/components/ui/dashboard/your-tasks-cards";
import { YourTasksDialogHost } from "@/components/ui/dashboard/your-tasks-dialog-host";
import { YourTasksDialogStoreProvider } from "@/lib/providers/your-tasks-dialog-store-provider";
import { sessionStartIn, toSessionDate } from "@/lib/session-window";
import { RelationshipKind } from "@/types/coaching-relationship";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { Some } from "@/types/option";
import { createMockEnrichedSession, mockParticipants } from "../test-utils";

// The real chain: card click → store → host → dialog hook → task data, with only the data hooks mocked.

const TZ = "America/Chicago";
const VIEWER = "coach-1";
const NOW = DateTime.fromISO("2026-11-19T10:00:00", { zone: TZ });
const local = (iso: string) => DateTime.fromISO(iso, { zone: TZ });

function session(id: string, start: string, first: string): EnrichedCoachingSession {
  return createMockEnrichedSession({
    id,
    date: toSessionDate(local(start)),
    topics: Some([]),
    participants: Some(
      mockParticipants(VIEWER, "coachee-1", RelationshipKind.Coaching, {
        coachee: { first_name: first, last_name: "Tran" },
      })
    ),
  });
}

const TODAY = session("s-today", "2026-11-19T14:00:00", "Priya");
const FRIDAY = session("s-friday", "2026-11-20T16:30:00", "Avery");

const h = vi.hoisted(() => ({ noop: () => {}, weeks: new Map<number, unknown>(), none: [] as unknown[], actions: new Map() }));

// SWR hands back the same data until it changes; so do these.
function weekOfSessions(start: DateTime) {
  const key = start.toMillis();
  if (!h.weeks.has(key)) {
    const sessions = [TODAY, FRIDAY].filter((s) => {
      const at = sessionStartIn(s.date, TZ);
      return at >= start && at < start.plus({ days: 7 });
    });
    h.weeks.set(key, { sessions, isLoading: false, isError: false, refresh: h.noop });
  }
  return h.weeks.get(key);
}

vi.mock("@/lib/hooks/use-now", () => ({ useNow: () => NOW }));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => TZ }));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: { userId: string }) => unknown) => select({ userId: VIEWER }),
}));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/hooks/use-week-sessions", () => ({
  useWeekSessions: (week: { start: DateTime }) => weekOfSessions(week.start),
}));
vi.mock("@/lib/api/relationship-actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/relationship-actions")>()),
  useForgetActionsOnOrganizationChange: () => {},
  useBatchRelationshipActionsGrouped: () => ({
    actionsByRelationship: h.actions,
    isLoading: false,
    isError: false,
    refresh: h.noop,
  }),
}));
vi.mock("@/lib/api/coaching-sessions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/coaching-sessions")>()),
  useNearestEachCoachingSessions: () => ({ sessions: h.none, isLoading: false, isError: undefined, refresh: h.noop }),
}));
vi.mock("@/lib/api/coaching-session-topics", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/coaching-session-topics")>()),
  useCoachingSessionTopicWrites: () => ({ create: vi.fn(), update: vi.fn(), delete: vi.fn(), reorder: vi.fn() }),
  useCoachingSessionTopicList: () => ({ topics: h.none, isLoading: false, isError: undefined, refresh: h.noop }),
}));
vi.mock("@/lib/api/actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/actions")>()),
  useActionMutation: () => ({ update: vi.fn() }),
}));
vi.mock("@/lib/hooks/use-sse-cache-invalidation", () => ({ useRefreshCoachingSessions: () => h.noop }));

function renderDashboard() {
  render(
    <YourTasksDialogStoreProvider>
      <YourTasksCards />
      <YourTasksDialogHost />
    </YourTasksDialogStoreProvider>
  );
}

describe("opening the Your tasks dialog from a card", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens on the week card's tasks from Work through it", () => {
    renderDashboard();
    const card = screen.getByTestId("your-tasks-this-week-card");
    fireEvent.click(within(card).getByRole("button", { name: "Work through it" }));
    const dialog = screen.getByRole("dialog", { name: "Your tasks" });
    expect(within(dialog).getByText("This week · 1 remaining")).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: "Add topics for Avery" })).toBeInTheDocument();
    expect(within(dialog).getByText("No topics yet. Add what you want to cover with Avery.")).toBeInTheDocument();
  });

  it("opens on the clicked session's task from a today row", () => {
    renderDashboard();
    const card = screen.getByTestId("your-tasks-today-card");
    fireEvent.click(within(card).getByRole("button", { name: /Priya/ }));
    const dialog = screen.getByRole("dialog", { name: "Your tasks" });
    expect(within(dialog).getByText("Today · 1 remaining")).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: "Add topics for Priya" })).toBeInTheDocument();
  });
});
