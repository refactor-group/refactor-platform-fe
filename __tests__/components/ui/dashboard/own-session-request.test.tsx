import "../../../test-utils/dashboard-mocks";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { DateTime } from "ts-luxon";
import { DashboardContainer } from "@/components/ui/dashboard/dashboard-container";
import { Toaster } from "@/components/ui/sonner";
import { WeekGridStoreProvider } from "@/lib/providers/week-grid-store-provider";
import { toast } from "@/lib/toast";
import { type FilterPerson, PersonGroup } from "@/lib/week-grid/filter";
import { server } from "@/test-utils/msw-server";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { type CoachingSessionRequest, CoachingSessionRequestStatus } from "@/types/coaching-session-request";
import { None, type Option, Some } from "@/types/option";
import { createMockCoachingSessionRequest, createMockEnrichedSession } from "../../../test-utils";
import { clickSend, FreshCache, NAMES, noteField, pickDay, pickTime, refuse, typeNote } from "../../../test-utils/move-requests";
import {
  ANN_BELL,
  BASE,
  held,
  liveUpdate,
  LiveUpdates,
  NOW,
  relationshipWire,
  requestableRelationship,
  requestWire,
  said,
  settle,
  toasts,
} from "../../../test-utils/session-requests";

// The dashboard as user-2, with a request of theirs, against a mocked backend.

const h = vi.hoisted(() => ({
  zone: "America/Chicago",
  wide: true,
  weekFailed: false,
  sessions: [] as unknown[],
  selected: { some: false, none: true } as unknown,
}));

vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: "user-2", canScheduleSessions: false, userSession: { id: "user-2", roles: [] } }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => h.zone, useProfileTimezone: () => h.zone }));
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
vi.mock("@/lib/hooks/use-last-session", () => ({
  useLastSession: () => Some(createMockEnrichedSession({ id: "last", date: "2025-12-16T16:00:00" })),
}));
vi.mock("@/lib/hooks/use-week-filter", () => ({
  useWeekFilter: () => ({ people: [], grouped: false, selected: h.selected, select: vi.fn(), clear: vi.fn(), load: vi.fn() }),
}));
vi.mock("@/lib/providers/new-session-dialog-store-provider", () => ({
  useNewSessionDialogStore: (select: (s: unknown) => unknown) => select({ open: None, openSchedule: vi.fn(), openMoveSession: vi.fn() }),
}));

const { Accepted, Declined, Lapsed } = CoachingSessionRequestStatus;
const request = createMockCoachingSessionRequest;
const JIM = requestableRelationship();
const ANN = requestableRelationship(
  { id: "rel-2", coach_id: "user-3", default_coaching_session_duration_minutes: Some(30) },
  { coach: ANN_BELL, coachee: NAMES.coachee }
);
const BLOCKED = { ...JIM, scheduling_blocked_by: "user-1" };
const SAM: FilterPerson = { userId: "u-sam", fullName: "Sam Ruiz", relationshipIds: ["rel-sam"], group: PersonGroup.Active };

let relationships: CoachingRelationshipWithUserNames[];
let requests: CoachingSessionRequest[];
let requestReads: number;
let relationshipReads: number;
let posts: { path: string; body: unknown }[];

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
const requestDialog = () => screen.queryByRole("dialog", { name: "Schedule a session" });
const panel = () => screen.getByRole("region", { name: "This week" });

const saying = (text: string) => toasts().find((t) => t.textContent!.replaceAll("\u00a0", " ").includes(text));
const okIn = (text: string) => within(saying(text)!).getByRole("button", { name: "OK" });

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
    expect(button("Schedule session")).not.toBeInTheDocument();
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
    expect(within(thursday()).queryByRole("button", { name: /^Schedule on/ })).not.toBeInTheDocument();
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

  it("isn't shown for another organization's request", async () => {
    requests = [request({ coaching_relationship_id: "rel-9", organization_id: "org-9" })];
    mockBackend();
    await visit();
    expect(requestReads).toBe(1);
    expect(cards()).toEqual([]);
  });

  it("closes its popover and moves focus on when it's answered meanwhile", async () => {
    mockBackend();
    const { user } = await visit();
    await user.click(card()!);
    requests = [];
    await liveUpdate();
    expect(popover()).not.toBeInTheDocument();
    await waitFor(() => expect(button("Schedule session")).toHaveFocus());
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

  it("withdraws, says so, and moves focus to Schedule session", async () => {
    mockBackend(() => {
      requests = [];
      return ok();
    });
    await withdrawFrom();
    await waitFor(() => expect(card()).not.toBeInTheDocument());
    expect(posts).toEqual(SENT);
    expect(said()).toEqual(["Request withdrawn"]);
    expect(popover()).not.toBeInTheDocument();
    await waitFor(() => expect(button("Schedule session")).toHaveFocus());
  });

  it.each<[string, () => void]>([
    ["there's no Schedule session", () => (relationships = [BLOCKED])],
    ["Schedule session is disabled", () => (h.weekFailed = true)],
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
    await waitFor(() => expect(button("Schedule session")).toHaveFocus());
  });

  it("disables both buttons while it's being sent, and keeps the card after a failure", async () => {
    const { landing, land } = held();
    mockBackend(async () => {
      await landing;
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

describe("asking again after Withdraw", () => {
  const listReads = (answer: () => Response | Promise<Response>) =>
    server.use(http.get(`${BASE}/users/user-2/coaching_session_requests`, answer));

  it.each<[string, boolean]>([
    ["before the refetch lands", true],
    ["after the refetch has landed", false],
  ])("starts a request of its own %s, and keeps what's typed", async (_, early) => {
    const { landing, land } = held();
    mockBackend();
    const { user } = await visit();
    listReads(() => landing.then(() => HttpResponse.json({ data: [] })));
    if (!early) land();
    await user.click(card()!);
    await user.click(button("Withdraw")!);
    await waitFor(() => expect(card()).not.toBeInTheDocument());
    if (!early) await settle();
    await user.click(button("Schedule session")!);
    expect(screen.queryByText(/^This replaces/)).not.toBeInTheDocument();
    pickDay("Friday, January 9");
    pickTime("10:00");
    typeNote("Dentist");
    if (early) clickSend();
    land();
    await settle();
    if (!early) {
      expect(noteField()).toHaveValue("Dentist");
      clickSend();
    }
    await waitFor(() => expect(requestDialog()).not.toBeInTheDocument());
    expect(posts).toEqual([
      { path: "/coaching_session_requests/sr-1/withdraw", body: {} },
      {
        path: "/coaching_session_requests",
        body: { coaching_relationship_id: "rel-1", requested_start: "2026-01-09T16:00:00", note: "Dentist" },
      },
    ]);
    expect(said()).not.toContain("This request is no longer open.");
  });

  it("keeps the open dialog when the refetch lands under it", async () => {
    const { landing, land } = held();
    mockBackend();
    const { user } = await visit();
    listReads(() => landing.then(() => HttpResponse.json({ data: [] })));
    await user.click(card()!);
    await user.click(button("Withdraw")!);
    await waitFor(() => expect(said()).toEqual(["Request withdrawn"]));
    await user.click(button("Schedule session")!);
    typeNote("Dentist");
    land();
    await settle();
    expect(requestDialog()).toBeInTheDocument();
    expect(noteField()).toHaveValue("Dentist");
    expect(said()).toEqual(["Request withdrawn"]);
  });

  it("stays gone when the refetch fails", async () => {
    mockBackend();
    const { user } = await visit();
    listReads(refuse(500, "boom"));
    await user.click(card()!);
    await user.click(button("Withdraw")!);
    await waitFor(() => expect(said()).toEqual(["Request withdrawn"]));
    await settle();
    expect(card()).not.toBeInTheDocument();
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
    expect(dialog.getByText("60 minutes with Jim Hodapp")).toBeInTheDocument();
    expect(dialog.queryByRole("combobox")).not.toBeInTheDocument();
    expect(dialog.getByRole("button", { name: /^Thursday, January 8/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Start time")).toHaveValue("15:00");
    expect(noteField()).toHaveValue("Dentist");
    pickTime("16:00");
    clickSend();
    await waitFor(() => expect(requestDialog()).not.toBeInTheDocument());
    expect(posts).toEqual([
      {
        path: "/coaching_session_requests",
        body: { coaching_relationship_id: "rel-1", requested_start: "2026-01-08T22:00:00", note: "Dentist", replaces_request_id: "sr-1" },
      },
    ]);
    await waitFor(() => expect(button(NAME.replace("3:00", "4:00"))).toBeInTheDocument());
    expect(cards()).toHaveLength(1);
    expect(said()).toEqual(["Request sent"]);
    await waitFor(() => expect(button("Schedule session")).toHaveFocus());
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
    await waitFor(() => expect(button("Schedule session")).toHaveFocus());
  });
});

describe("the answer", () => {
  const ACCEPTED = "Jim scheduled your session for Thu, Jan 8 at 3:00 PM, as you asked.";
  const DECLINED = "Jim declined your request for a session on Thu, Jan 8 at 3:00 PM.";
  const INSTEAD = "Jim scheduled a session at another time instead.";
  const ANOTHER_TIME = "Jim scheduled a session for Fri, Jan 9 at 10:00 AM instead.";
  const answeredAs = (status: CoachingSessionRequestStatus) => request({ status, coaching_session_id: Some("s-9") });
  const sessionAt = (date: string) => () =>
    HttpResponse.json({ data: { id: "s-9", coaching_relationship_id: "rel-1", date, duration_minutes: 60 } });
  const AS_ASKED = sessionAt("2026-01-08T21:00:00");
  const ON_FRIDAY = sessionAt("2026-01-09T16:00:00");
  const canceled = refuse(410, "cancelled");
  const readSession = (answer: () => Response | Promise<Response>) =>
    server.use(http.get(`${BASE}/coaching_sessions/s-9`, answer));

  it.each<[string, Partial<CoachingSessionRequest>, string]>([
    ["declined", { status: Declined }, DECLINED],
    ["declined with a note", { status: Declined, answer_note: Some("Away\nthat week") }, `${DECLINED}\n"Away that week"`],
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

  it.each<[string, CoachingSessionRequestStatus, () => Response, string[]]>([
    ["accepted, still at that time", Accepted, AS_ASKED, [ACCEPTED]],
    ["accepted, moved since", Accepted, ON_FRIDAY, [ANOTHER_TIME]],
    ["accepted, canceled since", Accepted, canceled, []],
    ["accepted, unreadable", Accepted, refuse(500, "boom"), [ACCEPTED]],
    ["scheduled instead", Lapsed, ON_FRIDAY, [ANOTHER_TIME]],
    ["scheduled instead, canceled since", Lapsed, canceled, []],
    ["scheduled instead, unreadable", Lapsed, refuse(404, "not_found"), [INSTEAD]],
  ])("waits for the session's own read when it was %s", async (_, status, read, text) => {
    const { landing, land } = held();
    requests = [answeredAs(status)];
    mockBackend();
    const answer = vi.fn(() => landing.then(read));
    readSession(answer);
    await visit();
    expect(answer).toHaveBeenCalled();
    expect(said()).toEqual([]);
    land();
    await settle();
    expect(said()).toEqual(text);
  });

  it.each([Accepted, Lapsed])("follows the session while it's showing, and goes when that's canceled (%s)", async (status) => {
    requests = [answeredAs(status)];
    mockBackend();
    readSession(ON_FRIDAY);
    await visit();
    expect(said()).toEqual([ANOTHER_TIME]);
    readSession(sessionAt("2026-01-10T16:00:00"));
    await liveUpdate();
    expect(said()).toEqual(["Jim scheduled a session for Sat, Jan 10 at 10:00 AM instead."]);
    readSession(canceled);
    await liveUpdate();
    expect(said()).toEqual([]);
  });

  it.each([Accepted, Lapsed])("isn't told once the request has lost its canceled session (%s)", async (status) => {
    requests = [answeredAs(status)];
    mockBackend();
    readSession(ON_FRIDAY);
    await visit();
    expect(said()).toEqual([ANOTHER_TIME]);
    requests = [request({ status, coaching_session_id: None })];
    await liveUpdate();
    expect(said()).toEqual([]);
  });

  it("reads the session again on coming back to the dashboard", async () => {
    requests = [answeredAs(Accepted)];
    mockBackend();
    readSession(AS_ASKED);
    const { rerender } = await visit();
    expect(said()).toEqual([ACCEPTED]);
    readSession(ON_FRIDAY);
    rerender(tree(false));
    sessionStorage.clear();
    rerender(tree());
    await settle();
    expect(said()).toEqual([ANOTHER_TIME]);
  });

  it("is marked seen by OK, and stays gone", async () => {
    requests = [answeredAs(Accepted)];
    mockBackend(() => {
      requests = [];
      return ok();
    });
    readSession(AS_ASKED);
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
    requests = [answeredAs(Accepted)];
    mockBackend(() => {
      requests = [];
      return ok();
    });
    readSession(AS_ASKED);
    const { user } = await visit();
    await user.click(okIn(ACCEPTED));
    await settle();
    sessionStorage.clear();
    await liveUpdate();
    // The first, one after OK, and the live update's.
    expect(requestReads).toBe(3);
    expect(said()).toEqual([]);
  });

  it("doesn't lose another answer that comes in while OK is being saved", async () => {
    const answer = request({ status: Declined });
    const another = request({ id: "sr-2", status: Declined, requested_start: "2026-01-09T21:00:00" });
    const saving = held();
    const reading = held();
    requests = [answer];
    mockBackend(async () => {
      await saving.landing;
      requests = [another];
      return ok();
    });
    const { user } = await visit();
    await user.click(okIn(DECLINED));
    server.use(
      http.get(
        `${BASE}/users/user-2/coaching_session_requests`,
        () => reading.landing.then(() => HttpResponse.json({ data: [answer, another].map(requestWire) })),
        { once: true }
      )
    );
    const update = liveUpdate();
    await settle();
    saving.land();
    await settle();
    reading.land();
    await update;
    await waitFor(() => expect(said()).toEqual(["Jim declined your request for a session on Fri, Jan 9 at 3:00 PM."]));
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
    requests = [answeredAs(Accepted), request({ id: "sr-2", status: Declined })];
    mockBackend((path) => {
      requests = requests.filter((r) => !path.includes(r.id));
      return ok();
    });
    readSession(AS_ASKED);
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
