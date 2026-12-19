import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DateTime } from "ts-luxon";
import { YourTasksCards } from "@/components/ui/dashboard/your-tasks-cards";
import { YourTasksDialogHost } from "@/components/ui/dashboard/your-tasks-dialog-host";
import { YourTasksDialogStoreProvider } from "@/lib/providers/your-tasks-dialog-store-provider";
import { sessionStartIn } from "@/lib/session-window";
import { Some } from "@/types/option";
import { CHICAGO, NOW, VIEWER, personSession } from "../lib/your-tasks-fixtures";

const session = (id: string, start: string, first: string) => personSession(id, first, "Tran", start, { topics: Some([]) });

const TODAY = session("s-today", "2026-08-18T16:30:00", "Priya");
const FRIDAY = session("s-friday", "2026-08-21T16:30:00", "Avery");

const h = vi.hoisted(() => ({ noop: () => {}, weeks: new Map<number, unknown>(), none: [] as unknown[], actions: new Map() }));

// SWR hands back the same data until it changes; so do these.
function weekOfSessions(start: DateTime) {
  const key = start.toMillis();
  if (!h.weeks.has(key)) {
    const sessions = [TODAY, FRIDAY].filter((s) => {
      const at = sessionStartIn(s.date, CHICAGO);
      return at >= start && at < start.plus({ days: 7 });
    });
    h.weeks.set(key, { sessions, isLoading: false, isError: false, refresh: h.noop });
  }
  return h.weeks.get(key);
}

vi.mock("@/lib/hooks/use-now", () => ({ useNow: () => NOW }));
vi.mock("@/lib/hooks/use-user-timezone", () => ({
  useUserTimezone: () => CHICAGO,
  useProfileTimezone: () => CHICAGO,
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: { userId: string }) => unknown) => select({ userId: VIEWER }),
}));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/hooks/use-week-sessions", () => ({
  useWeekSessions: (week: { start: DateTime }) => weekOfSessions(week.start),
}));
vi.mock("@/lib/api/user-actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/user-actions")>()),
  useUserActionsByRelationship: () => ({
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
  useRefreshActionLists: () => h.noop,
  useRefetchActionLists: () => h.noop,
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
