import { useEffect } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { DateTime } from "ts-luxon";
import { DashboardContainer } from "@/components/ui/dashboard/dashboard-container";
import { Toaster } from "@/components/ui/sonner";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { WeekGridStoreProvider } from "@/lib/providers/week-grid-store-provider";
import { toast } from "@/lib/toast";
import { type FilterPerson, PersonGroup } from "@/lib/week-grid/filter";
import { server } from "@/test-utils/msw-server";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { type CoachingSessionRequest, CoachingSessionRequestStatus } from "@/types/coaching-session-request";
import { None, type Option, Some } from "@/types/option";
import {
  COACH_VIEWER,
  COACHEE_VIEWER,
  createMockCoachingSessionRequest,
  createMockEnrichedSession,
  createMockRelationship,
} from "../../../test-utils";
import { clickSend, FreshCache, NAMES, noteField, pickTime, refuse } from "../../../test-utils/move-requests";
import { relationshipWire, requestWire } from "../../../test-utils/session-requests";
import { mockTimezoneDisplay } from "../../../test-utils/timezone-display";

// The dashboard as user-2, with a request of theirs, against a mocked backend.

const BASE = "http://localhost:4000";
// Tuesday, 9:00 AM in Chicago.
const NOW = DateTime.fromISO("2026-01-06T15:00:00Z");
const h = vi.hoisted(() => ({
  zone: "America/Chicago",
  wide: true,
  weekFailed: false,
  sessions: [] as unknown[],
  selected: { some: false, none: true } as unknown,
}));

vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: "user-2", canScheduleSessions: false, userSession: { id: "user-2", roles: [] } }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => h.zone, useProfileTimezone: () => h.zone }));
vi.mock("@/lib/hooks/use-timezone-display", () => ({ useTimezoneDisplay: () => mockTimezoneDisplay({ awayZone: None }) }));
vi.mock("@/lib/hooks/use-working-hours", () => ({ useWorkingHours: () => ({ start: 9 * 60, end: 17 * 60 }) }));
vi.mock("@/lib/hooks/use-media-query", () => ({
  useMediaQuery: (query: string) => Some(query === "(min-width: 1024px)" ? h.wide : true),
}));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/hooks/use-current-coaching-relationship", () => ({
  useCurrentCoachingRelationship: () => ({
    currentCoachingRelationshipId: null,
    setCurrentCoachingRelationshipId: vi.fn(),
    resetCoachingRelationshipState: vi.fn(),
  }),
}));
vi.mock("@/lib/hooks/use-week-sessions", () => ({
  useWeekSessions: () => ({ sessions: h.sessions, isLoading: false, isError: h.weekFailed, refresh: vi.fn() }),
  useAdjacentWeekSessions: () => ({ sessions: [], known: { from: NOW, to: NOW } }),
}));
vi.mock("@/lib/hooks/use-week-edges", () => ({ useWeekEdges: () => ({ hasEarlier: true }) }));
vi.mock("@/lib/hooks/use-last-session", () => ({
  useLastSession: () => Some(createMockEnrichedSession({ id: "last", date: "2025-12-16T16:00:00" })),
}));
vi.mock("@/lib/hooks/use-week-filter", () => ({
  useWeekFilter: () => ({ people: [], grouped: false, selected: h.selected, select: vi.fn(), clear: vi.fn(), load: vi.fn() }),
}));
vi.mock("@/lib/hooks/use-move-session", () => ({ useMoveSession: () => vi.fn() }));
vi.mock("@/components/ui/dashboard/use-session-actions", () => ({
  useSessionActions: () => ({ run: vi.fn(), dialogs: {} }),
}));
vi.mock("@/components/ui/dashboard/session-action-dialogs", () => ({ SessionActionDialogs: () => null }));
vi.mock("@/lib/providers/your-tasks-dialog-store-provider", () => ({ useYourTasksDialogStore: () => vi.fn() }));
vi.mock("@/lib/providers/new-session-dialog-store-provider", () => ({
  useNewSessionDialogStore: (select: (s: unknown) => unknown) => select({ openSchedule: vi.fn(), openMoveSession: vi.fn() }),
}));
vi.mock("@/components/ui/dashboard/next-session-card", () => ({ NextSessionCard: () => null }));
vi.mock("@/components/ui/dashboard/goals-overview-card", () => ({ GoalsOverviewCard: () => null }));
vi.mock("@/components/ui/dashboard/your-tasks-cards", () => ({ YourTasksCards: () => null }));

const { Accepted, Declined, Lapsed, Withdrawn } = CoachingSessionRequestStatus;
const request = createMockCoachingSessionRequest;
const JIM = createMockRelationship(
  { viewer: COACHEE_VIEWER, reschedule_notice_hours: Some(24), default_coaching_session_duration_minutes: Some(60) },
  NAMES
);
const ANN = createMockRelationship(
  {
    id: "rel-2",
    coach_id: "user-3",
    viewer: COACHEE_VIEWER,
    reschedule_notice_hours: Some(24),
    default_coaching_session_duration_minutes: Some(30),
  },
  { coach: { first_name: "Ann", last_name: "Bell" }, coachee: NAMES.coachee }
);
const BLOCKED = { ...JIM, scheduling_blocked_by: "user-1" };
const SAM: FilterPerson = { userId: "u-sam", fullName: "Sam Ruiz", relationshipIds: ["rel-sam"], group: PersonGroup.Active };

let relationships: CoachingRelationshipWithUserNames[];
let requests: CoachingSessionRequest[];
let requestReads: number;
let relationshipReads: number;
let posts: { path: string; body: unknown }[];
let refetch: () => Promise<unknown>;

const ok = () => HttpResponse.json({ data: {} });

function mockBackend(post: (path: string) => Response | Promise<Response> = ok) {
  server.use(
    http.get(`${BASE}/organizations/org-1/coaching_relationships`, () => {
      relationshipReads += 1;
      return HttpResponse.json({ data: relationships.map(relationshipWire) });
    }),
    http.get(`${BASE}/users/user-2/coaching_session_requests`, () => {
      requestReads += 1;
      return HttpResponse.json({ data: requests.map(requestWire) });
    }),
    http.get(`${BASE}/users/:userId/busy_times`, ({ request: { url } }) => {
      const query = new URL(url).searchParams;
      return HttpResponse.json({ data: { from: query.get("from"), to: query.get("to"), busy: [] } });
    }),
    http.post(`${BASE}/*`, async ({ request: sent }) => {
      const path = new URL(sent.url).pathname;
      posts.push({ path, body: await sent.json() });
      return post(path);
    })
  );
}

function LiveUpdates() {
  const refresh = useRefreshCoachingSessions();
  useEffect(() => {
    refetch = refresh;
  }, [refresh]);
  return null;
}

const tree = (onDashboard = true) => (
  <>
    <Toaster theme="light" />
    <FreshCache>
      <WeekGridStoreProvider>
        <LiveUpdates />
        {onDashboard && <DashboardContainer />}
      </WeekGridStoreProvider>
    </FreshCache>
  </>
);

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 40)));
const liveUpdate = async () => {
  await act(() => refetch());
  await settle();
};

async function visit() {
  const view = render(tree());
  await waitFor(() => expect(relationshipReads).toBeGreaterThan(0));
  await settle();
  return { ...view, user: userEvent.setup() };
}

const NAME = "3:00 PM, 60 min, Jim Hodapp, session request, waiting for an answer";
const TEXT = "You asked for a session on Thu, Jan 8 at 3:00 PM. Waiting for Jim.";
const button = (name: string) => screen.queryByRole("button", { name });
const card = () => button(NAME);
const cards = () => screen.queryAllByRole("button", { name: /session request, waiting/ });
const day = (name: string) => screen.getByRole("group", { name });
const thursday = () => day("Thursday, January 8");
const popover = () => screen.queryByRole("dialog", { name: "Your session request" });
const requestDialog = () => screen.queryByRole("dialog", { name: "Request a session" });
const panel = () => screen.getByRole("region", { name: "This week" });

const toasts = () => [...document.querySelectorAll("[data-sonner-toast]:not([data-removed='true']) [data-kind]")];
/** Exact words, with a note's line break and non-breaking spaces kept visible. */
const said = () => toasts().map((t) => t.querySelector("p, span")!.textContent!.replaceAll("\u00a0", " "));
const saying = (text: string) => toasts().find((t) => t.textContent!.replaceAll("\u00a0", " ").includes(text));
const okIn = (text: string) => within(saying(text) as HTMLElement).getByRole("button", { name: "OK" });

const session = (id: string, date: string, overrides: Partial<EnrichedCoachingSession> = {}) =>
  createMockEnrichedSession({ id, date, duration_minutes: 50, ...overrides });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW.toJSDate());
  vi.spyOn(console, "error").mockImplementation(() => {});
  toast.dismiss();
  sessionStorage.clear();
  Object.assign(h, { zone: "America/Chicago", wide: true, weekFailed: false, sessions: [], selected: None as Option<FilterPerson> });
  relationships = [JIM];
  requests = [request()];
  requestReads = 0;
  relationshipReads = 0;
  posts = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("reading requests", () => {
  it("reads nothing from an older backend", async () => {
    relationships = [{ ...JIM, default_coaching_session_duration_minutes: None }];
    mockBackend();
    await visit();
    expect(requestReads).toBe(0);
    expect(cards()).toEqual([]);
  });

  it("reads once, and shows a blocked coachee their request to withdraw but not change", async () => {
    relationships = [BLOCKED];
    mockBackend();
    const { user } = await visit();
    expect(requestReads).toBe(1);
    expect(button("Request session")).not.toBeInTheDocument();
    await user.click(card()!);
    expect(button("Withdraw")).toBeEnabled();
    expect(button("Change…")).not.toBeInTheDocument();
  });
});

describe("the card", () => {
  it("shows the time, the coach and what it waits for, on its day", async () => {
    mockBackend();
    await visit();
    const shown = within(thursday()).getByRole("button", { name: NAME });
    expect(shown).toHaveTextContent("3:00 PM · 60 minJim HodappSession requestWaiting for Jim");
    expect(shown).toHaveClass("border-dashed", "border-brand-border", "bg-card", "min-h-32");
    expect(shown).not.toHaveClass("shadow-card");
    expect(within(thursday()).queryByRole("button", { name: /^Request a session on/ })).not.toBeInTheDocument();
  });

  it("uses the viewer's zone for its day and time", async () => {
    h.zone = "Pacific/Auckland";
    mockBackend();
    await visit();
    // 9:00 PM on Thursday in UTC is already Friday there.
    const friday = within(day("Friday, January 9"));
    expect(friday.getByRole("button", { name: /^10:00 AM, 60 min, Jim Hodapp/ })).toBeInTheDocument();
    expect(cards()).toHaveLength(1);
  });

  it("shows in the phone's agenda, with a dot on its day", async () => {
    h.wide = false;
    mockBackend();
    const { user } = await visit();
    const pill = button("Thursday, January 8")!;
    expect(pill.dataset.hasSessions).toBe("true");
    expect(button("Wednesday, January 7")!.dataset.hasSessions).toBe("false");
    await user.click(pill);
    expect(card()).toBeInTheDocument();
    expect(screen.queryByText("No sessions")).not.toBeInTheDocument();
    await user.click(card()!);
    expect(within(popover()!).getByText(TEXT)).toBeInTheDocument();
  });

  it.each<[string, Option<string>, string[]]>([
    ["with a note", Some("Dentist"), ["Dentist"]],
    ["without a note", None, []],
  ])("opens what was asked for %s, and returns focus", async (_, note, quoted) => {
    requests = [request({ note })];
    mockBackend();
    const { user } = await visit();
    await user.click(card()!);
    expect(within(popover()!).getByText(TEXT)).toBeInTheDocument();
    expect([...popover()!.querySelectorAll("blockquote")].map((q) => q.textContent)).toEqual(quoted);
    expect(within(popover()!).getAllByRole("button").map((b) => b.textContent)).toEqual(["Withdraw", "Change…"]);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(card()).toHaveFocus());
  });

  it.each<[string, Partial<CoachingSessionRequest>]>([
    ["withdrawn", { status: Withdrawn }],
    ["declined", { status: Declined }],
    ["accepted", { status: Accepted }],
    ["for a time gone by", { requested_start: "2026-01-06T14:00:00" }],
    ["someone else's", { requester_id: "user-1" }],
    ["another organization's", { coaching_relationship_id: "rel-9", organization_id: "org-9" }],
  ])("isn't shown for a request that's %s", async (_, overrides) => {
    requests = [request(overrides)];
    mockBackend();
    await visit();
    expect(requestReads).toBe(1);
    expect(cards()).toEqual([]);
  });

  it("doesn't treat a request to review as the viewer's own", async () => {
    relationships = [{ ...JIM, viewer: COACH_VIEWER }];
    requests = [request({ requester_id: "user-1" })];
    mockBackend();
    await visit();
    expect(cards()).toEqual([]);
    expect(said()).toEqual(["Jim asked for a session on Thu, Jan 8 at 3:00 PM."]);
  });

  it("closes its popover and moves focus on when it's answered meanwhile", async () => {
    mockBackend();
    const { user } = await visit();
    await user.click(card()!);
    requests = [];
    await liveUpdate();
    expect(popover()).not.toBeInTheDocument();
    await waitFor(() => expect(button("Request session")).toHaveFocus());
  });
});

describe("a week with a request in it", () => {
  const MORNING = session("morning", "2026-01-08T16:00:00");
  const EVENING = session("evening", "2026-01-08T23:00:00");

  it("counts only sessions, and orders the day by start", async () => {
    h.sessions = [EVENING, MORNING];
    mockBackend();
    await visit();
    expect(panel()).toHaveTextContent("2 sessions");
    const order = [...thursday().querySelectorAll("[data-testid^='session-card-'], button[aria-haspopup='dialog'][aria-label]")]
      .map((el) => el.getAttribute("aria-label")!)
      .filter((label) => /^\d/.test(label))
      .map((label) => label.split(",")[0]);
    expect(order).toEqual(["10:00 AM", "3:00 PM", "5:00 PM"]);
  });

  it("isn't called empty, and explains no session shortcuts", async () => {
    mockBackend();
    await visit();
    expect(screen.queryByText("No sessions this week.")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Enter opens the session/)).not.toBeInTheDocument();
    requests = [];
    await liveUpdate();
    expect(screen.getByText("No sessions this week.")).toBeInTheDocument();
  });

  it("puts the now line above a request later today", async () => {
    requests = [request({ requested_start: "2026-01-06T21:00:00" })];
    mockBackend();
    await visit();
    const line = screen.getByRole("separator", { name: "Now, 9:00 AM" });
    expect(line.nextElementSibling).toBe(card());
  });

  it("dims a request outside the people filter, which then matches nothing", async () => {
    h.selected = Some(SAM);
    mockBackend();
    await visit();
    expect(card()).toHaveClass("opacity-[.28]");
    expect(card()).toHaveAccessibleDescription("Filtered out.");
    expect(screen.getByText("No sessions match this week.")).toBeInTheDocument();
  });

  it("can't be dragged, while a session beside it still can", async () => {
    h.sessions = [session("mine", "2026-01-08T16:00:00")];
    mockBackend();
    await visit();
    expect(screen.getByTestId("session-card-mine")).toHaveAttribute("data-draggable", "true");
    expect(card()).not.toHaveAttribute("aria-roledescription");
    expect(card()).not.toHaveAttribute("data-draggable");
  });

  it("leaves the requested time free to drop a session on", async () => {
    h.sessions = [session("mine", "2026-01-07T16:00:00")];
    mockBackend();
    await visit();
    vi.spyOn(thursday(), "getBoundingClientRect").mockReturnValue(new DOMRect(100, 0, 100, 100));
    fireEvent.mouseDown(screen.getByTestId("session-card-mine"), { button: 0, clientX: 150, clientY: 20 });
    fireEvent.mouseMove(document, { clientX: 150, clientY: 40 });
    await settle();
    fireEvent.mouseMove(document, { clientX: 150, clientY: 50 });
    expect(await screen.findByTestId("drop-slot-2026-01-08-15:00")).toHaveAttribute("data-state", "free");
    expect(card()).not.toBeInTheDocument();
    fireEvent.keyDown(document, { code: "Escape" });
    await waitFor(() => expect(card()).toBeInTheDocument());
  });

  it("stays usable when the week's sessions couldn't be loaded", async () => {
    h.weekFailed = true;
    mockBackend();
    const { user } = await visit();
    expect(screen.getByText("Couldn't load this week's sessions.")).toBeInTheDocument();
    await user.click(card()!);
    await user.click(button("Withdraw")!);
    await waitFor(() => expect(posts).toHaveLength(1));
  });
});

describe("Withdraw", () => {
  const withdrawFrom = async () => {
    const { user } = await visit();
    await user.click(card()!);
    await user.click(button("Withdraw")!);
    return user;
  };
  const SENT = [{ path: "/coaching_session_requests/sr-1/withdraw", body: {} }];

  it("withdraws, says so, and moves focus to Request session", async () => {
    mockBackend(() => {
      requests = [];
      return ok();
    });
    await withdrawFrom();
    await waitFor(() => expect(card()).not.toBeInTheDocument());
    expect(posts).toEqual(SENT);
    expect(said()).toEqual(["Request withdrawn"]);
    expect(popover()).not.toBeInTheDocument();
    await waitFor(() => expect(button("Request session")).toHaveFocus());
  });

  it.each<[string, () => void]>([
    ["there's no Request session", () => (relationships = [BLOCKED])],
    ["Request session is disabled", () => (h.weekFailed = true)],
  ])("moves focus to the week's heading when %s", async (_, prepare) => {
    prepare();
    mockBackend(() => {
      requests = [];
      return ok();
    });
    await withdrawFrom();
    await waitFor(() => expect(card()).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("heading", { name: "This week" })).toHaveFocus());
  });

  it("explains a request that was already answered, and drops it", async () => {
    mockBackend(() => {
      requests = [];
      return refuse(409, "session_request_not_pending")();
    });
    await withdrawFrom();
    await waitFor(() => expect(card()).not.toBeInTheDocument());
    expect(posts).toEqual(SENT);
    expect(said()).toEqual(["This request is no longer open."]);
    await waitFor(() => expect(button("Request session")).toHaveFocus());
  });

  it("disables both buttons while it's being sent, and keeps the card after a failure", async () => {
    let land = () => {};
    const held = new Promise<void>((resolve) => (land = resolve));
    mockBackend(async () => {
      await held;
      return refuse(500, "boom")();
    });
    const user = await withdrawFrom();
    await waitFor(() => expect(popover()).not.toBeInTheDocument());
    await user.click(card()!);
    expect(button("Withdraw")).toBeDisabled();
    expect(button("Change…")).toBeDisabled();
    land();
    await waitFor(() => expect(said()).toEqual(["Couldn't withdraw your request · Try again"]));
    await waitFor(() => expect(button("Withdraw")).toBeEnabled());
    expect(button("Change…")).toBeEnabled();
  });
});

describe("Change…", () => {
  const openChange = async () => {
    const { user } = await visit();
    await user.click(card()!);
    await user.click(button("Change…")!);
    expect(requestDialog()).toBeInTheDocument();
    return user;
  };

  it("opens filled in, for that coach alone, and replaces the request", async () => {
    relationships = [ANN, JIM];
    requests = [request({ note: Some("Dentist") })];
    mockBackend(() => {
      requests = [request({ id: "sr-2", requested_start: "2026-01-08T22:00:00" })];
      return ok();
    });
    await openChange();
    const dialog = within(requestDialog()!);
    expect(dialog.getByText("60 minutes with Jim")).toBeInTheDocument();
    expect(dialog.queryByRole("combobox")).not.toBeInTheDocument();
    expect(dialog.getByRole("button", { name: /^Thursday, January 8/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Start time")).toHaveValue("15:00");
    expect(noteField()).toHaveValue("Dentist");
    pickTime("16:00");
    clickSend();
    await waitFor(() => expect(requestDialog()).not.toBeInTheDocument());
    expect(posts).toEqual([
      {
        path: "/coaching_relationships/rel-1/session_requests",
        body: { requested_start: "2026-01-08T22:00:00", note: "Dentist", replaces_request_id: "sr-1" },
      },
    ]);
    await waitFor(() => expect(button(NAME.replace("3:00", "4:00"))).toBeInTheDocument());
    expect(cards()).toHaveLength(1);
    expect(said()).toEqual(["Request sent"]);
    await waitFor(() => expect(button("Request session")).toHaveFocus());
  });

  it("shows the month of a request that's further ahead", async () => {
    vi.setSystemTime(DateTime.fromISO("2026-01-27T15:00:00Z").toJSDate());
    requests = [request({ requested_start: "2026-02-01T21:00:00" })];
    mockBackend();
    await openChange();
    expect(within(requestDialog()!).getByRole("button", { name: /^Saturday, February 28/ })).toBeInTheDocument();
    expect(await screen.findByText("Nothing booked for Jim on Sunday, February 1.")).toBeInTheDocument();
  });

  it("returns focus to the card when it's closed", async () => {
    mockBackend();
    const user = await openChange();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(card()).toHaveFocus());
    expect(posts).toEqual([]);
  });

  it("closes, and says why, when the request is answered meanwhile", async () => {
    mockBackend();
    await openChange();
    requests = [];
    await liveUpdate();
    expect(requestDialog()).not.toBeInTheDocument();
    expect(said()).toEqual(["This request is no longer open."]);
    await waitFor(() => expect(button("Request session")).toHaveFocus());
  });
});

describe("the answer", () => {
  const ACCEPTED = "Jim scheduled your session for Thu, Jan 8 at 3:00 PM, as you asked.";
  const DECLINED = "Jim declined your request for a session on Thu, Jan 8 at 3:00 PM.";
  const INSTEAD = "Jim scheduled a session at another time instead.";
  const lapsed = () => request({ status: Lapsed, coaching_session_id: Some("s-9") });
  const readSession = (answer: () => Response | Promise<Response>) =>
    server.use(http.get(`${BASE}/coaching_sessions/s-9`, answer));

  it.each<[string, Partial<CoachingSessionRequest>, string]>([
    ["accepted", { status: Accepted, coaching_session_id: Some("s-9") }, ACCEPTED],
    ["declined", { status: Declined }, DECLINED],
    ["declined with a note", { status: Declined, answer_note: Some("Away\nthat week") }, `${DECLINED}\n"Away that week"`],
    ["lapsed with no session known", { status: Lapsed }, INSTEAD],
  ])("is told for a request that was %s, whatever week is showing", async (_, overrides, text) => {
    requests = [request({ requested_start: "2026-01-08T21:00:00", ...overrides })];
    mockBackend();
    const read = vi.fn(refuse(404, "not_found"));
    readSession(read);
    const { user } = await visit();
    await waitFor(() => expect(said()).toEqual([text]));
    await user.click(button("Next week")!);
    await settle();
    expect(said()).toEqual([text]);
    expect(read).not.toHaveBeenCalled();
  });

  it("waits for the other session's time, then names it", async () => {
    let land = () => {};
    const held = new Promise<void>((resolve) => (land = resolve));
    requests = [lapsed()];
    mockBackend();
    readSession(async () => {
      await held;
      return HttpResponse.json({
        data: { id: "s-9", coaching_relationship_id: "rel-1", date: "2026-01-09T16:00:00", duration_minutes: 60 },
      });
    });
    await visit();
    expect(said()).toEqual([]);
    land();
    await waitFor(() => expect(said()).toEqual(["Jim scheduled a session for Fri, Jan 9 at 10:00 AM instead."]));
  });

  it("leaves the time out when that session can't be read", async () => {
    requests = [lapsed()];
    mockBackend();
    readSession(refuse(404, "not_found"));
    await visit();
    await waitFor(() => expect(said()).toEqual([INSTEAD]));
  });

  it("is marked seen by OK, and stays gone", async () => {
    requests = [request({ status: Accepted })];
    mockBackend(() => {
      requests = [];
      return ok();
    });
    const { user, rerender } = await visit();
    await user.click(okIn(ACCEPTED));
    await waitFor(() => expect(posts).toEqual([{ path: "/coaching_session_requests/sr-1/seen", body: {} }]));
    await settle();
    expect(said()).toEqual([]);
    // Coming back shows the cached list first, and a new tab wouldn't know the message was closed.
    server.use(http.get(`${BASE}/users/user-2/coaching_session_requests`, () => new Promise<Response>(() => {})));
    rerender(tree(false));
    sessionStorage.clear();
    rerender(tree());
    await settle();
    expect(said()).toEqual([]);
  });

  it("stays gone after a refetch", async () => {
    requests = [request({ status: Accepted })];
    mockBackend(() => {
      requests = [];
      return ok();
    });
    const { user } = await visit();
    await user.click(okIn(ACCEPTED));
    await settle();
    sessionStorage.clear();
    await liveUpdate();
    expect(requestReads).toBe(2);
    expect(said()).toEqual([]);
  });

  it("isn't marked seen by closing it", async () => {
    requests = [request({ status: Declined })];
    mockBackend();
    await visit();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(said()).toEqual([]));
    await liveUpdate();
    expect(said()).toEqual([]);
    expect(posts).toEqual([]);
  });

  it("can wait beside another, and closing one leaves the other", async () => {
    requests = [request({ status: Accepted }), request({ id: "sr-2", status: Declined })];
    mockBackend((path) => {
      requests = requests.filter((r) => !path.includes(r.id));
      return ok();
    });
    const { user } = await visit();
    await waitFor(() => expect([...said()].sort()).toEqual([DECLINED, ACCEPTED].sort()));
    await user.click(okIn(ACCEPTED));
    await settle();
    expect(said()).toEqual([DECLINED]);
    expect(posts.map((p) => p.path)).toEqual(["/coaching_session_requests/sr-1/seen"]);
  });

  it("logs only why, never the note, when it can't be marked seen", async () => {
    requests = [request({ status: Declined, answer_note: Some("Private"), note: Some("Secret") })];
    mockBackend(refuse(500, "boom"));
    const { user } = await visit();
    await user.click(okIn(DECLINED));
    await waitFor(() => expect(posts).toHaveLength(1));
    await settle();
    expect(vi.mocked(console.error).mock.calls).toEqual([["Failed to mark an answered request seen:", "other"]]);
    expect(said()).toEqual([]);
  });
});
