import type { ReactNode } from "react";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DateTime } from "ts-luxon";
import { DueDatePicker } from "@/components/ui/coaching-sessions/action-card-parts";
import { StatusMetaLine } from "@/components/ui/status/status-meta-line";
import { TooltipProvider } from "@/components/ui/tooltip";
import { usePanelActions } from "@/lib/hooks/use-panel-actions";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { AuthStoreProvider } from "@/lib/providers/auth-store-provider";
import { TimezoneDisplayProvider } from "@/lib/providers/timezone-display-provider";
import type { Action } from "@/types/action";
import type { CoachingSession } from "@/types/coaching-session";
import { ItemStatus } from "@/types/general";
import { noName } from "@/types/membership";
import { type Option, None, Some } from "@/types/option";
import { wireInstantOf } from "@/types/wire-instant";
import { createMockUser } from "../test-utils";

vi.unmock("@/lib/hooks/use-user-timezone");

const browser = vi.hoisted(() => ({ zone: "America/Chicago" }));
vi.mock("@/lib/timezone-utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/timezone-utils")>()),
  getBrowserTimezone: () => browser.zone,
}));

const data = vi.hoisted(() => ({ actions: [] as unknown[], sessions: [] as unknown[] }));
vi.mock("@/lib/api/user-actions", () => ({
  useUserActionsList: () => ({ actions: data.actions, isLoading: false, isError: undefined, refresh: vi.fn() }),
}));
vi.mock("@/lib/api/coaching-sessions", () => ({
  useCoachingSessionList: () => ({
    coachingSessions: data.sessions,
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  }),
}));
vi.mock("@/lib/api/actions", () => ({
  useActionMutation: () => ({ create: vi.fn(), update: vi.fn(), delete: vi.fn(), isLoading: false, error: null }),
}));
vi.mock("swr", async (importOriginal) => ({
  ...(await importOriginal<typeof import("swr")>()),
  useSWRConfig: () => ({ mutate: vi.fn() }),
}));

const CHICAGO = "America/Chicago";
const USER = "user-a";
const REL = "rel-1";
// Midnight Aug 20 in Chicago, 10:00 PM Aug 19 in Los Angeles, 6:00 AM Aug 20 in Lisbon.
const D = DateTime.fromISO("2026-08-20T05:00:00Z");
const BEFORE_THE_DUE_DAY = "2026-08-18T12:00:00Z";
const LATE_ON_THE_DUE_DAY = "2026-08-21T04:30:00Z";
const THE_DAY_AFTER = "2026-08-21T05:30:00Z";
const STAMP = DateTime.fromISO("2026-08-01T12:00:00Z");

/** The browser zone a stored override shows, or None for no override. */
type Override = Option<string>;
const CASES: Array<[string, Override]> = [
  ["America/Los_Angeles", Some("America/Los_Angeles")],
  ["Europe/Lisbon", Some("Europe/Lisbon")],
  ["Asia/Tokyo", Some("Asia/Tokyo")],
  ["no override", None],
];

function makeSession(id: string, date: string): CoachingSession {
  return { id, coaching_relationship_id: REL, date, created_at: STAMP, updated_at: STAMP } as CoachingSession;
}

function makeAction(id: string, sessionId: string, due: DateTime): Action {
  return {
    id,
    coaching_session_id: sessionId,
    goal_id: None,
    body: "An action",
    user_id: USER,
    status: ItemStatus.NotStarted,
    status_changed_at: STAMP,
    due_by: Some(due),
    created_at: STAMP,
    updated_at: STAMP,
    updated_at_wire: wireInstantOf(STAMP),
    assignee_ids: [],
    viewer_last_reviewed_at: None,
  };
}

const PREVIOUS = makeSession("s-previous", "2026-08-13T15:00:00");
// 10:30 PM Aug 19 in Chicago, already Aug 20 in Lisbon and Tokyo.
const TARGET = makeSession("s-target", "2026-08-20T03:30:00");
const SESSIONS = [PREVIOUS, TARGET];
const ACTIONS = [
  makeAction("a-before-previous", PREVIOUS.id, DateTime.fromISO("2026-08-10T05:00:00Z")),
  makeAction("a-in-window", PREVIOUS.id, DateTime.fromISO("2026-08-17T05:00:00Z")),
  makeAction("a-on-session-day", PREVIOUS.id, DateTime.fromISO("2026-08-19T05:00:00Z")),
  makeAction("a-due-d", PREVIOUS.id, D),
  makeAction("a-created-in-target", TARGET.id, DateTime.fromISO("2026-08-18T05:00:00Z")),
];
// D is the day after the session in Chicago, so it is not due there.
const DUE_IN_CHICAGO = ["a-in-window", "a-on-session-day"];

function signIn(override: Override) {
  browser.zone = override.some ? override.val : CHICAGO;
  const userSession = createMockUser({ id: USER, timezone: CHICAGO });
  localStorage.setItem(
    "auth-store",
    JSON.stringify({ state: { userId: USER, userSession, isLoggedIn: true }, version: 2 })
  );
  if (override.none) return;
  localStorage.setItem(
    "timezone-display",
    JSON.stringify({ state: { byUser: { [USER]: { override: override.val, answered: [] } } }, version: 1 })
  );
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthStoreProvider>
      <TimezoneDisplayProvider>
        <TooltipProvider>{children}</TooltipProvider>
      </TimezoneDisplayProvider>
    </AuthStoreProvider>
  );
}

function DisplayZone() {
  return <span data-testid="display-zone">{useUserTimezone()}</span>;
}

const displayZoneOf = (override: Override) => (override.some ? override.val : CHICAGO);

function renderWithZone(children: ReactNode) {
  return render(
    <Providers>
      <DisplayZone />
      {children}
    </Providers>
  );
}

function statusLine() {
  return (
    <StatusMetaLine status={ItemStatus.NotStarted} dueBy={Some(D)} statusChangedAt={STAMP} locale="en-US" />
  );
}

describe.each(CASES)("due days with the display zone in %s", (_label, override) => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(BEFORE_THE_DUE_DAY));
    localStorage.clear();
    data.actions = ACTIONS;
    data.sessions = SESSIONS;
    signIn(override);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the display zone the case expects", () => {
    renderWithZone(null);
    expect(screen.getByTestId("display-zone")).toHaveTextContent(displayZoneOf(override));
  });

  it("shows the due day of the profile zone in the picker", () => {
    renderWithZone(<DueDatePicker value={D} onChange={vi.fn()} locale="en-US" variant="button" />);
    expect(screen.getByTestId("display-zone")).toHaveTextContent(displayZoneOf(override));
    expect(screen.getByRole("button", { name: /Aug 20, 2026/ })).toBeInTheDocument();
  });

  it("stores a picked day as midnight in the profile zone", () => {
    const onChange = vi.fn();
    renderWithZone(<DueDatePicker value={D} onChange={onChange} locale="en-US" variant="button" />);
    fireEvent.click(screen.getByRole("button", { name: /Aug 20, 2026/ }));
    fireEvent.click(screen.getByRole("gridcell", { name: "25" }));

    expect(onChange).toHaveBeenCalledTimes(1);
    const picked: DateTime = onChange.mock.calls[0][0];
    expect(picked.toUTC().toISO()).toBe("2026-08-25T05:00:00.000Z");
  });

  it("reads due late on the profile zone's due day", () => {
    vi.setSystemTime(new Date(LATE_ON_THE_DUE_DAY));
    renderWithZone(statusLine());
    const line = screen.getByText("Due Aug 20");
    expect(line).toHaveAttribute("data-meta", "due");
  });

  it("reads overdue once the profile zone's due day has passed", () => {
    vi.setSystemTime(new Date(THE_DAY_AFTER));
    renderWithZone(statusLine());
    const line = screen.getByText("Due Aug 20");
    expect(line).toHaveAttribute("data-meta", "overdue");
  });

  it("lists the same actions on the session's Due tab", () => {
    const { result } = renderHook(
      () => ({
        displayZone: useUserTimezone(),
        panel: usePanelActions({
          userId: USER,
          coachingSessionId: TARGET.id,
          coachingRelationshipId: REL,
          nameOf: noName,
        }),
      }),
      { wrapper: Providers }
    );

    expect(result.current.displayZone).toBe(displayZoneOf(override));
    expect(result.current.panel.reviewActions.map((a) => a.id).sort()).toEqual(DUE_IN_CHICAGO);
  });
});

describe("a status change under an override", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(BEFORE_THE_DUE_DAY));
    localStorage.clear();
    signIn(Some("Asia/Tokyo"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("dates it in the display zone", () => {
    // 9:30 AM Aug 16 in Tokyo, 7:30 PM Aug 15 in Chicago.
    const completed = DateTime.fromISO("2026-08-16T00:30:00Z");
    renderWithZone(
      <StatusMetaLine status={ItemStatus.Completed} dueBy={None} statusChangedAt={completed} locale="en-US" />
    );
    expect(screen.getByText("Done Aug 16")).toHaveAttribute("data-meta", "done");
  });
});
