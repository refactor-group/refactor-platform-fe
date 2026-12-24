import "../../../test-utils/dashboard-mocks";
import { useEffect } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { DateTime } from "ts-luxon";
import { useSWRConfig } from "swr";
import { DashboardContainer } from "@/components/ui/dashboard/dashboard-container";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { WeekGridStoreProvider } from "@/lib/providers/week-grid-store-provider";
import { server } from "@/test-utils/msw-server";
import { type CoachingRelationshipWithUserNames, RelationshipKind } from "@/types/coaching-relationship";
import { type CoachingSessionRequest, CoachingSessionRequestStatus } from "@/types/coaching-session-request";
import { None, Some } from "@/types/option";
import {
  COACH_VIEWER,
  COLLEAGUE_VIEWER,
  createMockCoachingSessionRequest,
  createMockRelationship,
} from "../../../test-utils";
import { clickSend, FreshCache, NAMES, noteField, pickDay, pickTime, refuse, sendButton, typeNote } from "../../../test-utils/move-requests";
import {
  ANN_BELL,
  BASE,
  held,
  NOW,
  relationshipWire,
  requestableRelationship,
  requestWire,
  settle,
} from "../../../test-utils/session-requests";

// The dashboard, its week panel, the dialog and their hooks together, against a mocked backend, as user-2.

const ZONE = "America/Chicago";
const h = vi.hoisted(() => ({
  organizationId: "org-1",
  currentRelationshipId: null as string | null,
  readOnly: false,
  wide: true,
  openSchedule: vi.fn(),
  toast: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.unmock("@/lib/hooks/use-not-a-member-toast");
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: "user-2", canScheduleSessions: false, userSession: { id: "user-2", roles: [] } }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => ZONE, useProfileTimezone: () => ZONE }));
vi.mock("@/lib/hooks/use-media-query", () => ({
  useMediaQuery: (query: string) => Some(query === "(min-width: 1024px)" ? h.wide : true),
}));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: h.organizationId }),
}));
vi.mock("@/lib/hooks/use-current-coaching-relationship", () => ({
  useCurrentCoachingRelationship: () => ({
    currentCoachingRelationshipId: h.currentRelationshipId,
    setCurrentCoachingRelationshipId: vi.fn(),
    resetCoachingRelationshipState: vi.fn(),
  }),
}));
vi.mock("@/lib/hooks/use-week-sessions", () => ({
  useWeekSessions: () => ({ sessions: [], isLoading: false, isError: h.readOnly, refresh: vi.fn() }),
  useAdjacentWeekSessions: () => ({ sessions: [], known: { from: NOW, to: NOW } }),
}));
vi.mock("@/lib/hooks/use-last-session", () => ({ useLastSession: () => None }));
vi.mock("@/lib/hooks/use-week-filter", () => ({
  useWeekFilter: () => ({ people: [], grouped: false, selected: None, select: vi.fn(), clear: vi.fn(), load: vi.fn() }),
}));
vi.mock("@/lib/providers/new-session-dialog-store-provider", () => ({
  useNewSessionDialogStore: (select: (s: unknown) => unknown) =>
    select({ open: None, openSchedule: h.openSchedule, openMoveSession: vi.fn() }),
}));
vi.mock("@/lib/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/toast")>()),
  toast: Object.assign(h.toast, { success: h.toastSuccess, error: h.toastError, dismiss: vi.fn() }),
}));

type Relationship = CoachingRelationshipWithUserNames;

const JIM = requestableRelationship();
const ANN = requestableRelationship(
  {
    id: "rel-2",
    coach_id: "user-3",
    reschedule_notice_hours: Some(72),
    default_coaching_session_duration_minutes: Some(30),
  },
  { coach: ANN_BELL, coachee: NAMES.coachee }
);
const COACHED_BY_ME = createMockRelationship({ id: "rel-3", coach_id: "user-2", coachee_id: "user-4", viewer: COACH_VIEWER });

let relationships: Relationship[];
let requests: CoachingSessionRequest[];
let relationshipReads: string[];
let requestReads: string[];
/** The viewer's own, as naive UTC starts of an hour each. */
let ownSessions: string[];
let posts: { path: string; body: unknown }[];
let refetchLists: () => Promise<unknown>;

const created = () => HttpResponse.json({ data: {} }, { status: 201 });

function mockBackend(create: () => Response | Promise<Response> = created) {
  server.use(
    http.get(`${BASE}/organizations/:organizationId/coaching_relationships`, ({ params }) => {
      relationshipReads.push(String(params.organizationId));
      return HttpResponse.json({ data: relationships.map(relationshipWire) });
    }),
    http.get(`${BASE}/users/user-2/coaching_session_requests`, ({ request }) => {
      requestReads.push(new URL(request.url).search);
      return HttpResponse.json({ data: requests.map(requestWire) });
    }),
    http.get(`${BASE}/users/:userId/busy_times`, ({ request, params }) => {
      const query = new URL(request.url).searchParams;
      // Jim is busy 3 to 4 PM on Thursday.
      const busy = params.userId === "user-1" ? [{ start: "2026-01-08T21:00:00", end: "2026-01-08T22:00:00" }] : [];
      return HttpResponse.json({ data: { from: query.get("from"), to: query.get("to"), busy } });
    }),
    http.get(`${BASE}/users/user-2/coaching_sessions`, () =>
      HttpResponse.json({
        data: ownSessions.map((date) => ({
          id: date,
          coaching_relationship_id: "rel-1",
          date,
          duration_minutes: 60,
          title: null,
          created_at: date,
          updated_at: date,
        })),
      })
    ),
    http.post(`${BASE}/*`, async ({ request }) => {
      posts.push({ path: new URL(request.url).pathname, body: await request.json() });
      return create();
    })
  );
}

/** Refetches what a live update would. */
function LiveUpdates() {
  const { mutate } = useSWRConfig();
  const refreshSessions = useRefreshCoachingSessions();
  useEffect(() => {
    refetchLists = () =>
      Promise.all([
        refreshSessions(),
        mutate((key) => Array.isArray(key) && String(key[0]).endsWith("/coaching_relationships")),
      ]);
  }, [mutate, refreshSessions]);
  return null;
}

const tree = () => (
  <FreshCache>
    <WeekGridStoreProvider>
      <LiveUpdates />
      <DashboardContainer />
    </WeekGridStoreProvider>
  </FreshCache>
);

const liveUpdate = () => act(() => refetchLists());
const scheduleButton = () => screen.queryByRole("button", { name: "Schedule session" });
const emptyDayButtons = () => screen.queryAllByRole("button", { name: /^Schedule on/ });
const dialog = () => screen.queryByRole("dialog", { name: "Schedule a session" });
const REPLACES = /^This replaces your request for Thu, Jan 8 at 3:00\sPM\.$/;

async function openDialog() {
  const user = userEvent.setup();
  const view = render(tree());
  await user.click(await screen.findByRole("button", { name: "Schedule session" }));
  expect(dialog()).toBeInTheDocument();
  return { user, ...view };
}

async function chooseCoach(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole("combobox", { name: "Coach" }));
  await user.click(screen.getByRole("option", { name }));
}

const pickFridayMorning = () => {
  pickDay("Friday, January 9");
  pickTime("10:00");
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW.toJSDate());
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(h, {
    organizationId: "org-1",
    currentRelationshipId: null,
    readOnly: false,
    wide: true,
  });
  relationships = [JIM];
  requests = [];
  relationshipReads = [];
  requestReads = [];
  ownSessions = [];
  posts = [];
});
afterEach(() => vi.useRealTimers());

describe("who can ask", () => {
  const expectNoOffer = () => {
    expect(scheduleButton()).not.toBeInTheDocument();
    expect(emptyDayButtons()).toEqual([]);
  };
  const expectNothing = () => {
    expectNoOffer();
    expect(requestReads).toEqual([]);
  };

  it.each<[string, Relationship[]]>([
    ["an older backend", [{ ...JIM, default_coaching_session_duration_minutes: None }]],
    ["someone who only coaches", [COACHED_BY_ME]],
  ])("offers nothing and reads no requests for %s", async (_, loaded) => {
    relationships = loaded;
    mockBackend();
    render(tree());
    await waitFor(() => expect(relationshipReads).toHaveLength(1));
    await settle();
    expectNothing();
  });

  it("offers nothing to a colleague, but reads their requests", async () => {
    relationships = [{ ...JIM, kind: RelationshipKind.Colleague, viewer: COLLEAGUE_VIEWER }];
    mockBackend();
    render(tree());
    await waitFor(() => expect(requestReads).toHaveLength(1));
    await settle();
    expectNoOffer();
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ["load", () => new Promise<Response>(() => {})],
    ["fail to load", refuse(500, "boom")],
  ])("offers nothing and reads no requests while relationships %s", async (_, answer) => {
    mockBackend();
    server.use(http.get(`${BASE}/organizations/org-1/coaching_relationships`, answer));
    render(tree());
    await settle();
    expectNothing();
  });

  it("drops the offer and an open dialog on an organization switch, before the next one loads", async () => {
    requests = [createMockCoachingSessionRequest()];
    mockBackend();
    server.use(http.get(`${BASE}/organizations/org-2/coaching_relationships`, () => new Promise<Response>(() => {})));
    const { rerender } = await openDialog();
    await screen.findByText(REPLACES);
    requestReads = [];
    h.organizationId = "org-2";
    rerender(tree());
    await settle();
    expectNothing();
    expect(dialog()).not.toBeInTheDocument();
    expect(h.toast).not.toHaveBeenCalled();
  });

  it("reads the organization's requests once there's a coach to ask", async () => {
    mockBackend();
    render(tree());
    await waitFor(() => expect(requestReads).toEqual(["?organization_id=org-1"]));
  });
});

describe("the buttons", () => {
  it("gives a coachee the brand button, and empty days once the notice allows", async () => {
    mockBackend();
    render(tree());
    const request = await screen.findByRole("button", { name: "Schedule session" });
    expect(request).toHaveClass("bg-brand");
    expect(request.querySelector(".lucide-plus")).toBeInTheDocument();
    expect(emptyDayButtons().map((b) => b.getAttribute("aria-label"))).toEqual(
      ["Wednesday, January 7", "Thursday, January 8", "Friday, January 9", "Saturday, January 10", "Sunday, January 11"].map(
        (day) => `Schedule on ${day}`
      )
    );
    expect(emptyDayButtons()[0]).toHaveTextContent("Schedule");
  });

  it("offers a day any one of the coaches accepts", async () => {
    relationships = [ANN, JIM];
    mockBackend();
    render(tree());
    await screen.findByRole("button", { name: "Schedule session" });
    expect(emptyDayButtons()).toHaveLength(5);
  });

  it("offers nothing on a day that ends just as the notice does", async () => {
    // Midnight at the end of Wednesday is 39 hours away.
    relationships = [{ ...JIM, reschedule_notice_hours: Some(39) }];
    mockBackend();
    render(tree());
    await screen.findByRole("button", { name: "Schedule session" });
    expect(emptyDayButtons()).toHaveLength(4);
  });

  it("opens on an empty day, with it picked and its month shown, and returns focus to it", async () => {
    vi.setSystemTime(DateTime.fromISO("2026-01-27T15:00:00Z").toJSDate());
    mockBackend();
    const user = userEvent.setup();
    render(tree());
    const sunday = await screen.findByRole("button", { name: "Schedule on Sunday, February 1" });
    await user.click(sunday);
    expect(within(dialog()!).getByRole("button", { name: /^Sunday, February 1(,|$)/ })).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByText("Nothing booked for Jim on Sunday, February 1.")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(sunday).toHaveFocus());
  });

  it("is disabled on a read-only week, with nothing on empty days", async () => {
    h.readOnly = true;
    mockBackend();
    render(tree());
    expect(await screen.findByRole("button", { name: "Schedule session" })).toBeDisabled();
    expect(emptyDayButtons()).toEqual([]);
  });

  it("has no empty-day button on a phone", async () => {
    h.wide = false;
    mockBackend();
    render(tree());
    await screen.findByRole("button", { name: "Schedule session" });
    expect(emptyDayButtons()).toEqual([]);
  });
});

describe("the dialog", () => {
  it("names the only coach, with no picker and no day picked", async () => {
    mockBackend();
    const { user } = await openDialog();
    expect(screen.getByText("60 minutes with Jim Hodapp")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(dialog()!).queryByRole("button", { pressed: true })).not.toBeInTheDocument();
    expect(screen.getByText("Choose a date and time.")).toBeInTheDocument();
    pickDay("Tuesday, January 6");
    pickTime("17:00");
    expect(screen.getByText("Choose a time at least 24 hours from now.")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(scheduleButton()).toHaveFocus());
  });

  it.each([
    [null, "Ann Bell"],
    ["rel-1", "Jim Hodapp"],
    ["rel-3", "Ann Bell"],
  ])("starts on the current relationship (%s), else the first by name", async (current, name) => {
    h.currentRelationshipId = current;
    relationships = [JIM, ANN];
    mockBackend();
    const { user } = await openDialog();
    const picker = screen.getByRole("combobox", { name: "Coach" });
    expect(picker).toHaveTextContent(name);
    await user.click(picker);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Ann Bell", "Jim Hodapp"]);
  });

  it("follows a switch of coach, keeps what was picked, and asks the second one", async () => {
    h.currentRelationshipId = "rel-1";
    relationships = [JIM, ANN];
    requests = [createMockCoachingSessionRequest({ id: "sr-ann", coaching_relationship_id: "rel-2" })];
    mockBackend();
    const { user } = await openDialog();
    pickDay("Thursday, January 8");
    pickTime("15:00");
    typeNote("Dentist");
    expect(await screen.findByText("Jim is busy then.")).toBeInTheDocument();
    expect(sendButton()).not.toBeInTheDocument();
    expect(screen.queryByText(REPLACES)).not.toBeInTheDocument();

    await chooseCoach(user, "Ann Bell");
    expect(screen.getByText("30 minutes with Ann Bell")).toBeInTheDocument();
    expect(screen.getByText("Choose a time at least 3 days from now.")).toBeInTheDocument();
    expect(screen.getByText(REPLACES)).toBeInTheDocument();
    expect(await screen.findByText("Nothing booked for Ann on Thursday, January 8.")).toBeInTheDocument();
    expect(screen.queryByText(/is busy then/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Thursday, January 8/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Start time")).toHaveValue("15:00");
    expect(noteField()).toHaveValue("Dentist");

    pickDay("Monday, January 12");
    clickSend();
    await waitFor(() => expect(dialog()).not.toBeInTheDocument());
    expect(posts).toEqual([
      {
        path: "/coaching_session_requests",
        body: { coaching_relationship_id: "rel-2", requested_start: "2026-01-12T21:00:00", note: "Dentist", replaces_request_id: "sr-ann" },
      },
    ]);
  });

  it("suggests times free for both, and never stops for the viewer's own session", async () => {
    // 10:00 AM on Thursday.
    ownSessions = ["2026-01-08T16:00:00"];
    mockBackend();
    await openDialog();
    pickDay("Thursday, January 8");
    expect(await screen.findByRole("button", { name: "9:00 AM" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "10:00 AM" })).not.toBeInTheDocument();
    pickTime("10:30");
    expect(screen.getByText("You have another session then.")).toBeInTheDocument();
    expect(sendButton()).toBeEnabled();
    pickTime("14:30");
    expect(screen.getByText("This will overlap with a time Jim is not available.")).toBeInTheDocument();
    expect(screen.getByText("Choose another time.")).toBeInTheDocument();
    expect(sendButton()).not.toBeInTheDocument();
  });

  it("suggests nothing until the viewer's own sessions are read", async () => {
    const { landing, land } = held();
    mockBackend();
    server.use(
      http.get(`${BASE}/users/user-2/coaching_sessions`, async () => {
        await landing;
        return HttpResponse.json({ data: [] });
      })
    );
    await openDialog();
    pickDay("Thursday, January 8");
    expect(await screen.findByText(/Jim's busy times on/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "9:00 AM" })).not.toBeInTheDocument();
    land();
    expect(await screen.findByRole("button", { name: "9:00 AM" })).toBeInTheDocument();
  });

  it("closes quietly once the coach can't be asked any more", async () => {
    requests = [createMockCoachingSessionRequest()];
    mockBackend();
    await openDialog();
    await screen.findByText(REPLACES);
    relationships = [{ ...JIM, scheduling_blocked_by: "user-1" }];
    requests = [];
    await liveUpdate();
    expect(dialog()).not.toBeInTheDocument();
    relationships = [JIM];
    await liveUpdate();
    expect(scheduleButton()).toBeInTheDocument();
    expect(dialog()).not.toBeInTheDocument();
  });
});

describe("the request it replaces", () => {
  it("closes the dialog when it's answered meanwhile", async () => {
    requests = [createMockCoachingSessionRequest()];
    mockBackend();
    await openDialog();
    await screen.findByText(REPLACES);
    requests = [createMockCoachingSessionRequest({ status: CoachingSessionRequestStatus.Declined })];
    await liveUpdate();
    expect(dialog()).not.toBeInTheDocument();
    expect(h.toast.mock.calls).toEqual([["This request is no longer open."]]);
  });

  it("can load late", async () => {
    const { landing, land } = held();
    mockBackend();
    server.use(
      http.get(`${BASE}/users/user-2/coaching_session_requests`, async () => {
        await landing;
        return HttpResponse.json({ data: [requestWire(createMockCoachingSessionRequest())] });
      })
    );
    await openDialog();
    expect(screen.queryByText(REPLACES)).not.toBeInTheDocument();
    land();
    expect(await screen.findByText(REPLACES)).toBeInTheDocument();
    expect(h.toast).not.toHaveBeenCalled();
  });

  it("changes with the coach, without closing", async () => {
    h.currentRelationshipId = "rel-1";
    relationships = [JIM, ANN];
    requests = [createMockCoachingSessionRequest()];
    mockBackend();
    const { user } = await openDialog();
    await screen.findByText(REPLACES);
    await chooseCoach(user, "Ann Bell");
    expect(screen.queryByText(REPLACES)).not.toBeInTheDocument();
    await chooseCoach(user, "Jim Hodapp");
    expect(screen.getByText(REPLACES)).toBeInTheDocument();
    expect(h.toast).not.toHaveBeenCalled();
  });

  it("is never someone else's", async () => {
    requests = [createMockCoachingSessionRequest({ requester_id: "user-1" })];
    mockBackend();
    await openDialog();
    await settle();
    expect(screen.queryByText(/This replaces/)).not.toBeInTheDocument();
  });

  it("is left out when the list can't be read", async () => {
    mockBackend();
    server.use(http.get(`${BASE}/users/user-2/coaching_session_requests`, refuse(404, "not_found")));
    await openDialog();
    pickFridayMorning();
    clickSend();
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].body).toEqual({ coaching_relationship_id: "rel-1", requested_start: "2026-01-09T16:00:00" });
  });
});

describe("sending", () => {
  it.each<[string, string, CoachingSessionRequest[], object]>([
    ["no note", "  ", [], {}],
    ["a note", " Dentist ", [], { note: "Dentist" }],
    ["a request to replace", "", [createMockCoachingSessionRequest()], { replaces_request_id: "sr-1" }],
  ])("sends naive UTC with %s, then closes, refetches and says so", async (_, note, open, extra) => {
    requests = open;
    mockBackend();
    await openDialog();
    if (open.length > 0) await screen.findByText(REPLACES);
    pickFridayMorning();
    typeNote(note);
    clickSend();
    await waitFor(() => expect(dialog()).not.toBeInTheDocument());
    expect(posts).toEqual([
      { path: "/coaching_session_requests", body: { coaching_relationship_id: "rel-1", requested_start: "2026-01-09T16:00:00", ...extra } },
    ]);
    expect(h.toastSuccess.mock.calls).toEqual([["Request sent"]]);
    await waitFor(() => expect(requestReads).toHaveLength(2));
    await waitFor(() => expect(scheduleButton()).toHaveFocus());
  });

  it("names only the new request when reopened before the refetch lands", async () => {
    requests = [createMockCoachingSessionRequest()];
    mockBackend();
    const { user } = await openDialog();
    await screen.findByText(REPLACES);
    pickFridayMorning();
    const { landing, land } = held();
    server.use(
      http.get(`${BASE}/users/user-2/coaching_session_requests`, async () => {
        await landing;
        const next = createMockCoachingSessionRequest({ id: "sr-2", requested_start: "2026-01-09T16:00:00" });
        return HttpResponse.json({ data: [requestWire(next)] });
      })
    );
    clickSend();
    await waitFor(() => expect(dialog()).not.toBeInTheDocument());
    await user.click(scheduleButton()!);
    expect(screen.queryByText(/This replaces/)).not.toBeInTheDocument();
    land();
    expect(await screen.findByText(/^This replaces your request for Fri, Jan 9 at 10:00\sAM\.$/)).toBeInTheDocument();
    expect(h.toast).not.toHaveBeenCalled();
  });

  it("can't change the coach while it's being sent", async () => {
    relationships = [JIM, ANN];
    const { landing, land } = held();
    mockBackend(() => landing.then(() => HttpResponse.json({ data: requestWire(createMockCoachingSessionRequest()) })));
    await openDialog();
    pickFridayMorning();
    const picker = screen.getByRole("combobox", { name: "Coach" });
    expect(picker).toBeEnabled();
    clickSend();
    await waitFor(() => expect(picker).toBeDisabled());
    land();
    await waitFor(() => expect(dialog()).not.toBeInTheDocument());
  });

  const sendRefused = async (status: number, reason: string, details = {}) => {
    mockBackend(refuse(status, reason, details));
    await openDialog();
    pickFridayMorning();
    typeNote("Private");
    clickSend();
    await waitFor(() => expect(h.toastError).toHaveBeenCalledTimes(1));
    await settle();
  };

  it("stays open and refetches the notice when the time is inside it", async () => {
    await sendRefused(409, "inside_notice_period");
    expect(h.toastError).toHaveBeenCalledWith("That time is too soon. Choose a later one.");
    expect(dialog()).toBeInTheDocument();
    expect(noteField()).toHaveValue("Private");
    expect(relationshipReads).toHaveLength(2);
    expect(vi.mocked(console.error).mock.calls).toEqual([["Failed to create a session request:", "inside_notice_period"]]);
  });

  it("stays open and refetches the busy times when the coach has just become busy", async () => {
    let reads = 0;
    const countBusyReads = ({ request }: { request: Request }) => {
      if (request.url.includes("/busy_times")) reads += 1;
    };
    server.events.on("request:start", countBusyReads);
    await sendRefused(409, "coach_busy");
    server.events.removeListener("request:start", countBusyReads);
    expect(h.toastError).toHaveBeenCalledWith("Your coach is busy then. Choose another time.");
    expect(dialog()).toBeInTheDocument();
    expect(noteField()).toHaveValue("Private");
    expect(reads).toBe(2);
  });

  it("closes and refetches when the replaced request was already answered", async () => {
    await sendRefused(409, "session_request_not_pending");
    expect(h.toastError).toHaveBeenCalledWith("This request is no longer open.");
    expect(dialog()).not.toBeInTheDocument();
    expect(requestReads).toHaveLength(2);
    expect(relationshipReads).toHaveLength(1);
    expect(h.toast).not.toHaveBeenCalled();
  });

  it("names the coach who left the organization", async () => {
    await sendRefused(409, "participant_not_a_member", { user_id: "user-1", organization_id: "org-1" });
    expect(h.toastError.mock.calls[0][0]).toContain("Jim Hodapp is no longer in this organization");
    expect(dialog()).not.toBeInTheDocument();
  });
});
