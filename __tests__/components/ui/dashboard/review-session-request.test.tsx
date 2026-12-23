import { useEffect } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { DateTime } from "ts-luxon";
import { DashboardContainer } from "@/components/ui/dashboard/dashboard-container";
import { NewSessionDialogHost } from "@/components/ui/new-session/new-session-dialog-host";
import { Toaster } from "@/components/ui/sonner";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { NewSessionDialogStoreProvider, useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import { WeekGridStoreProvider } from "@/lib/providers/week-grid-store-provider";
import type { NewSessionRequest } from "@/lib/stores/new-session-dialog-store";
import { toast } from "@/lib/toast";
import { type FilterPerson, PersonGroup } from "@/lib/week-grid/filter";
import { server } from "@/test-utils/msw-server";
import { type CoachingRelationshipWithUserNames, RelationshipKind } from "@/types/coaching-relationship";
import { type CoachingSessionRequest, CoachingSessionRequestStatus } from "@/types/coaching-session-request";
import { None, type Option, Some } from "@/types/option";
import {
  COACH_VIEWER,
  COACHEE_VIEWER,
  createMockCoachingSessionRequest,
  createMockEnrichedSession,
  createMockRelationship,
  mockParticipants,
} from "../../../test-utils";
import { FreshCache, refuse } from "../../../test-utils/move-requests";
import { relationshipWire, requestWire } from "../../../test-utils/session-requests";
import { mockTimezoneDisplay } from "../../../test-utils/timezone-display";

// The dashboard as user-1, with a request from Caleb to answer, against a mocked backend.

const BASE = "http://localhost:4000";
// Tuesday, 9:00 AM in Chicago.
const NOW = DateTime.fromISO("2026-01-06T15:00:00Z");
const h = vi.hoisted(() => ({
  zone: "America/Chicago",
  wide: true,
  sessions: [] as unknown[],
  selected: { some: false, none: true } as unknown,
}));

vi.unmock("@/lib/hooks/use-not-a-member-toast");
vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: "user-1", canScheduleSessions: true, userSession: { id: "user-1", roles: [] } }),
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
  useWeekSessions: () => ({ sessions: h.sessions, isLoading: false, isError: false, refresh: vi.fn() }),
  useAdjacentWeekSessions: () => ({ sessions: [], known: { from: NOW, to: NOW } }),
}));
vi.mock("@/lib/hooks/use-week-edges", () => ({ useWeekEdges: () => ({ hasEarlier: true }) }));
vi.mock("@/lib/hooks/use-last-session", () => ({ useLastSession: () => None }));
vi.mock("@/lib/hooks/use-week-filter", () => ({
  useWeekFilter: () => ({ people: [], grouped: false, selected: h.selected, select: vi.fn(), clear: vi.fn(), load: vi.fn() }),
}));
vi.mock("@/lib/hooks/use-move-session", () => ({ useMoveSession: () => vi.fn() }));
vi.mock("@/components/ui/dashboard/use-session-actions", () => ({
  useSessionActions: () => ({ run: vi.fn(), dialogs: {} }),
}));
vi.mock("@/components/ui/dashboard/session-action-dialogs", () => ({ SessionActionDialogs: () => null }));
vi.mock("@/lib/providers/your-tasks-dialog-store-provider", () => ({ useYourTasksDialogStore: () => vi.fn() }));
vi.mock("@/components/ui/dashboard/next-session-card", () => ({ NextSessionCard: () => null }));
vi.mock("@/components/ui/dashboard/goals-overview-card", () => ({ GoalsOverviewCard: () => null }));
vi.mock("@/components/ui/dashboard/your-tasks-cards", () => ({ YourTasksCards: () => null }));

const { Accepted, Declined, Lapsed, Withdrawn } = CoachingSessionRequestStatus;
const request = createMockCoachingSessionRequest;
const JIM = { first_name: "Jim", last_name: "Hodapp" };
const CALEB = createMockRelationship(
  { viewer: COACH_VIEWER, reschedule_notice_hours: Some(24), default_coaching_session_duration_minutes: Some(45) },
  { coach: JIM, coachee: { first_name: "Caleb", last_name: "Bourg" } }
);
/** Who coaches the viewer. */
const ANN = createMockRelationship(
  {
    id: "rel-2",
    coach_id: "user-3",
    coachee_id: "user-1",
    viewer: COACHEE_VIEWER,
    reschedule_notice_hours: Some(24),
    default_coaching_session_duration_minutes: Some(30),
  },
  { coach: { first_name: "Ann", last_name: "Bell" }, coachee: JIM }
);
const SAM: FilterPerson = { userId: "u-sam", fullName: "Sam Ruiz", relationshipIds: ["rel-sam"], group: PersonGroup.Active };
const REPLACEMENT = request({ id: "sr-2", requested_start: "2026-01-08T22:00:00" });

/** The viewer's own session with Priya, in another organization. */
const priyaAt = (date: string) => ({
  id: "s-priya",
  coaching_relationship_id: "rel-3",
  date,
  duration_minutes: 60,
  title: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  relationship: { id: "rel-3", coach_id: "user-1", coachee_id: "user-4", organization_id: "org-2" },
  participants: mockParticipants("user-1", "user-4", RelationshipKind.Coaching, {
    coachee: { first_name: "Priya", last_name: "Raman" },
  }),
});

type Answer = () => Response | Promise<Response>;

let relationships: CoachingRelationshipWithUserNames[];
let requests: CoachingSessionRequest[];
let requestReads: number;
let busyReads: number;
let readBusy: Answer;
let posts: { path: string; body: unknown }[];
let refetch: () => Promise<unknown>;
let newSession: Option<NewSessionRequest>;

/** Answered, so the backend no longer sends the request. */
const answered: Answer = () => {
  requests = [];
  return HttpResponse.json({ data: {} });
};

function mockBackend(answer: Answer = answered) {
  server.use(
    http.get(`${BASE}/organizations/org-1/coaching_relationships`, () =>
      HttpResponse.json({ data: relationships.map(relationshipWire) })
    ),
    http.get(`${BASE}/users/user-1/coaching_session_requests`, () => {
      requestReads += 1;
      return HttpResponse.json({ data: requests.map(requestWire) });
    }),
    http.get(`${BASE}/users/user-1/coaching_sessions`, () => {
      busyReads += 1;
      return readBusy();
    }),
    http.get(`${BASE}/*`, () => HttpResponse.json({ data: [] })),
    http.post(`${BASE}/*`, async ({ request: sent }) => {
      posts.push({ path: new URL(sent.url).pathname, body: await sent.json() });
      return answer();
    })
  );
}

function Outside() {
  const refresh = useRefreshCoachingSessions();
  const open = useNewSessionDialogStore((s) => s.open);
  useEffect(() => {
    refetch = refresh;
    newSession = open.some ? Some(open.val.request) : None;
  }, [refresh, open]);
  return <NewSessionDialogHost />;
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 40)));
const liveUpdate = async () => {
  await act(() => refetch());
  await settle();
};
/** Holds an answer until `land` is called. */
function held() {
  let land = () => {};
  const landing = new Promise<void>((resolve) => (land = resolve));
  return { landing, land: () => land() };
}

async function visit() {
  render(
    <>
      <Toaster theme="light" />
      <FreshCache>
        <NewSessionDialogStoreProvider>
          <WeekGridStoreProvider>
            <Outside />
            <DashboardContainer />
          </WeekGridStoreProvider>
        </NewSessionDialogStoreProvider>
      </FreshCache>
    </>
  );
  await waitFor(() => expect(requestReads).toBeGreaterThan(0));
  await settle();
  return userEvent.setup();
}

const NAME = "3:00 PM, 60 min, Caleb Bourg, session request, review";
const FREE = "You have no other session booked at this time.";
const button = (name: string) => screen.queryByRole("button", { name });
/** Also while a dialog hides it. */
const card = (name = NAME) => screen.queryByRole("button", { name, hidden: true });
const cards = () => screen.queryAllByRole("button", { name: /session request, review$/, hidden: true });
const day = (name: string) => screen.getByRole("group", { name });
const thursday = () => day("Thursday, January 8");
const review = () => screen.queryByRole("dialog", { name: "Caleb asked for a session" });
const accept = () => button("Schedule Thu 3:00 PM")!;
const messageField = () => screen.getByLabelText("Message to Caleb (optional)");
const heading = () => screen.getByRole("heading", { name: "This week" });
const closed = () => waitFor(() => expect(review()).not.toBeInTheDocument());

const said = () =>
  [...document.querySelectorAll("[data-sonner-toast]:not([data-removed='true']) [data-kind]")].map((t) =>
    t.querySelector("p, span")!.textContent!.replaceAll("\u00a0", " ")
  );

async function openReview(answer?: Answer) {
  mockBackend(answer);
  const user = await visit();
  await user.click(card()!);
  expect(review()).toBeInTheDocument();
  await screen.findByText(FREE);
  return user;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW.toJSDate());
  vi.spyOn(console, "error").mockImplementation(() => {});
  toast.dismiss();
  sessionStorage.clear();
  Object.assign(h, { zone: "America/Chicago", wide: true, sessions: [], selected: None as Option<FilterPerson> });
  relationships = [CALEB];
  requests = [request()];
  requestReads = 0;
  busyReads = 0;
  readBusy = () => HttpResponse.json({ data: [] });
  posts = [];
  newSession = None;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the card", () => {
  it("shows the time, who asked and Review, as one button on its day", async () => {
    mockBackend();
    await visit();
    const shown = within(thursday()).getByRole("button", { name: NAME });
    expect(shown).toHaveTextContent("3:00 PM · 60 minCaleb BourgSession requestReview");
    expect(shown).toHaveClass("border-dashed", "border-brand-border", "bg-card", "min-h-32");
    expect(shown.querySelector("button, a")).toBeNull();
    expect(within(shown).getByText("Review")).toHaveClass("bg-fill", "rounded-full");
    expect(said()).toEqual(["Caleb asked for a session on Thu, Jan 8 at 3:00 PM."]);
  });

  it("uses the viewer's zone for its day and time", async () => {
    h.zone = "Pacific/Auckland";
    mockBackend();
    await visit();
    // 9:00 PM on Thursday in UTC is already Friday there.
    expect(within(day("Friday, January 9")).getByRole("button", { name: NAME.replace("3:00 PM", "10:00 AM") })).toBeInTheDocument();
    expect(cards()).toHaveLength(1);
  });

  it("shows in the phone's agenda, and opens Review there", async () => {
    h.wide = false;
    mockBackend();
    const user = await visit();
    await user.click(button("Thursday, January 8")!);
    expect(card()).not.toHaveClass("min-h-32");
    await user.click(card()!);
    expect(review()).toBeInTheDocument();
  });

  it("is dimmed by the people filter", async () => {
    h.selected = Some(SAM);
    mockBackend();
    await visit();
    expect(card()).toHaveClass("opacity-[.28]");
    expect(card()).toHaveAccessibleDescription("Filtered out.");
    expect(screen.getByText("No sessions match this week.")).toBeInTheDocument();
  });

  it("isn't counted and can't be dragged, unlike a session beside it", async () => {
    h.sessions = [createMockEnrichedSession({ id: "mine", date: "2026-01-08T16:00:00", duration_minutes: 50 })];
    mockBackend();
    await visit();
    expect(screen.getByRole("region", { name: "This week" })).toHaveTextContent("1 session");
    expect(screen.getByTestId("session-card-mine")).toHaveAttribute("data-draggable", "true");
    expect(card()).not.toHaveAttribute("aria-roledescription");
    expect(card()).not.toHaveAttribute("data-draggable");
  });

  it("isn't shown to someone who can't schedule in that relationship", async () => {
    relationships = [{ ...CALEB, viewer: COACHEE_VIEWER }];
    mockBackend();
    await visit();
    expect(cards()).toEqual([]);
  });

  it.each<[string, Partial<CoachingSessionRequest>]>([
    ["accepted", { status: Accepted }],
    ["declined", { status: Declined }],
    ["lapsed", { status: Lapsed }],
    ["withdrawn", { status: Withdrawn }],
    ["for a time gone by", { requested_start: "2026-01-06T14:00:00" }],
  ])("isn't shown for a request that's %s", async (_, overrides) => {
    requests = [request(overrides)];
    mockBackend();
    await visit();
    expect(cards()).toEqual([]);
    expect(said()).toEqual([]);
  });
});

describe("Review", () => {
  it("shows the one requested time, at the request's own length, and the note", async () => {
    requests = [request({ note: Some("Dentist") })];
    await openReview();
    const dialog = review()!;
    expect(within(dialog).getByRole("heading").nextElementSibling).toBeNull();
    const times = [...dialog.querySelectorAll("dt")];
    expect(times.map((t) => t.parentElement!.textContent)).toEqual(["RequestedThu, Jan 83:00 to 4:00 PM"]);
    expect(dialog.querySelector("blockquote")).toHaveTextContent("Dentist");
    expect(within(dialog).getAllByRole("button").map((b) => b.textContent)).toEqual(
      expect.arrayContaining(["Decline…", "Pick another time…", "Schedule Thu 3:00 PM"])
    );
  });

  it("reads the viewer's calendar only while it's open", async () => {
    mockBackend();
    const user = await visit();
    expect(busyReads).toBe(0);
    await user.click(card()!);
    expect(await screen.findByText(FREE)).toBeInTheDocument();
    expect(busyReads).toBe(1);
  });

  it.each<[string, Answer, string]>([
    ["overlaps", () => HttpResponse.json({ data: [priyaAt("2026-01-08T21:30:00")] }), "Overlaps with Priya, 3:30–4:30 PM"],
    ["is loading", () => new Promise<Response>(() => {}), "Checking your calendar…"],
    ["couldn't be read", refuse(500, "boom"), "Couldn't check your calendar."],
  ])("says when the calendar %s, and still allows it", async (_, read, line) => {
    readBusy = read;
    mockBackend();
    const user = await visit();
    await user.click(card()!);
    expect(await within(review()!).findByText(line)).toBeInTheDocument();
    expect(accept()).toBeEnabled();
  });

  it("returns focus to the card when it's closed unanswered", async () => {
    const user = await openReview();
    await user.keyboard("{Escape}");
    await closed();
    await waitFor(() => expect(card()).toHaveFocus());
    expect(posts).toEqual([]);
    await settle();
    expect(said()).toEqual([]);
  });
});

describe("answering", () => {
  const ACCEPT = { path: "/coaching_session_requests/sr-1/accept", body: {} };
  const SCHEDULED = "Scheduled · Caleb Bourg · Thursday, January 8 · 3:00 PM · 60 min";

  it("schedules the request, says so, refreshes and moves focus on", async () => {
    const user = await openReview();
    await user.click(accept());
    await closed();
    await waitFor(() => expect(card()).not.toBeInTheDocument());
    expect(posts).toEqual([ACCEPT]);
    expect(requestReads).toBe(2);
    await waitFor(() => expect(heading()).toHaveFocus());
    await settle();
    expect(said()).toEqual([SCHEDULED]);
  });

  it.each<[string, string, object]>([
    ["with a message, trimmed", "  Away then ", { note: "Away then" }],
    ["without one", "", {}],
  ])("declines %s", async (_, typed, body) => {
    const user = await openReview();
    await user.click(button("Decline…")!);
    if (typed) await user.type(messageField(), typed);
    await user.click(button("Decline request")!);
    await closed();
    await waitFor(() => expect(card()).not.toBeInTheDocument());
    expect(posts).toEqual([{ path: "/coaching_session_requests/sr-1/decline", body }]);
    expect(requestReads).toBe(2);
    await waitFor(() => expect(heading()).toHaveFocus());
    await settle();
    expect(said()).toEqual(["Request declined"]);
  });

  it("isn't interrupted by a live update while it's being sent", async () => {
    const { landing, land } = held();
    const user = await openReview(async () => {
      requests = [];
      await landing;
      return HttpResponse.json({ data: {} });
    });
    await user.click(accept());
    await waitFor(() => expect(posts).toHaveLength(1));
    await liveUpdate();
    expect(card()).not.toBeInTheDocument();
    expect(review()).toBeInTheDocument();
    expect(said()).toEqual([]);
    land();
    await closed();
    await settle();
    expect(said()).toEqual([SCHEDULED]);
    expect(heading()).toHaveFocus();
  });

  it("can't be opened again until the refetch lands", async () => {
    const { landing, land } = held();
    const user = await openReview();
    server.use(
      http.get(`${BASE}/users/user-1/coaching_session_requests`, () => landing.then(() => HttpResponse.json({ data: [] })))
    );
    await user.click(accept());
    await closed();
    await user.click(card()!);
    expect(review()).not.toBeInTheDocument();
    land();
    await waitFor(() => expect(card()).not.toBeInTheDocument());
    await waitFor(() => expect(heading()).toHaveFocus());
    expect(said()).toEqual([SCHEDULED]);
  });
});

describe("a refused answer", () => {
  it.each([
    ["session_request_not_pending", {}, "This request is no longer open."],
    ["requested_time_passed", {}, "That time has already passed."],
    [
      "participant_not_a_member",
      { user_id: "user-2", organization_id: "org-1" },
      "Caleb Bourg is no longer in this organization · Ask an admin to add Caleb Bourg back",
    ],
  ])("closes and says why once for %s", async (reason, details, message) => {
    const user = await openReview(() => {
      requests = [];
      return refuse(409, reason, details)();
    });
    await user.click(accept());
    await closed();
    await liveUpdate();
    expect(card()).not.toBeInTheDocument();
    expect(said()).toEqual([message]);
    expect(heading()).toHaveFocus();
  });

  it("stays open with what was typed after a server error, and never logs it", async () => {
    const user = await openReview(refuse(500, "boom"));
    await user.click(button("Decline…")!);
    await user.type(messageField(), "Away then");
    await user.click(button("Decline request")!);
    await waitFor(() => expect(said()).toEqual(["Couldn't decline the request · Try again"]));
    await waitFor(() => expect(button("Decline request")).toBeEnabled());
    expect(messageField()).toHaveValue("Away then");
    expect(vi.mocked(console.error).mock.calls.flat().join(" ")).not.toContain("Away");
  });

  it("stays open when scheduling hits a server error", async () => {
    const user = await openReview(refuse(500, "boom"));
    await user.click(accept());
    await waitFor(() => expect(said()).toEqual(["Couldn't schedule the session · Try again"]));
    await waitFor(() => expect(accept()).toBeEnabled());
  });
});

describe("a request that changes while Review is open", () => {
  it("closes when it's replaced, and answers the new one only once that's opened", async () => {
    const user = await openReview();
    requests = [REPLACEMENT];
    await liveUpdate();
    expect(review()).not.toBeInTheDocument();
    expect(said()).toEqual(["Caleb asked for a session on Thu, Jan 8 at 4:00 PM.", "Caleb changed this request."]);
    expect(posts).toEqual([]);
    expect(document.body).not.toHaveFocus();
    await user.click(card(NAME.replace("3:00", "4:00"))!);
    await user.click(button("Schedule Thu 4:00 PM")!);
    await waitFor(() => expect(posts.map((p) => p.path)).toEqual(["/coaching_session_requests/sr-2/accept"]));
  });

  it("answers what was on screen when a replacement lands while it's being sent", async () => {
    const { landing, land } = held();
    const user = await openReview(async () => {
      await landing;
      return refuse(500, "boom")();
    });
    await user.click(accept());
    await waitFor(() => expect(posts).toHaveLength(1));
    requests = [REPLACEMENT];
    await liveUpdate();
    expect(review()).toHaveTextContent("3:00 to 4:00 PM");
    expect(accept()).toBeDisabled();
    land();
    await closed();
    expect(posts.map((p) => p.path)).toEqual(["/coaching_session_requests/sr-1/accept"]);
    await waitFor(() => expect(said()).toContain("Caleb changed this request."));
  });

  it("closes when it's withdrawn or answered elsewhere", async () => {
    await openReview();
    requests = [];
    await liveUpdate();
    expect(review()).not.toBeInTheDocument();
    expect(said()).toEqual(["This request is no longer open."]);
    await waitFor(() => expect(heading()).toHaveFocus());
  });

  it("closes when its time comes", async () => {
    await openReview();
    vi.setSystemTime(DateTime.fromISO("2026-01-08T21:00:00Z").toJSDate());
    fireEvent(document, new Event("visibilitychange"));
    await closed();
    await waitFor(() => expect(said()).toEqual(["That time has already passed."]));
    await waitFor(() => expect(heading()).toHaveFocus());
  });

  it("stays open through a refetch of the same request", async () => {
    await openReview();
    await liveUpdate();
    expect(requestReads).toBe(2);
    expect(review()).toBeInTheDocument();
    expect(said()).toEqual([]);
  });
});

describe("Pick another time…", () => {
  const newSessionDialog = () => screen.queryByRole("dialog", { name: "New session" });

  async function pickAnother(answer?: Answer) {
    const user = await openReview(answer);
    await user.click(button("Pick another time…")!);
    await closed();
    await waitFor(() => expect(newSessionDialog()).toBeInTheDocument());
    await settle();
    return user;
  }

  it("opens New session for that request, then returns focus to the card", async () => {
    const user = await pickAnother();
    if (newSession.none || newSession.val.kind !== "answer") throw new Error("expected New session for a request");
    const { asked, requester } = newSession.val;
    expect(requester.id).toBe("user-2");
    expect(asked).toMatchObject({ id: "sr-1", coaching_relationship_id: "rel-1", requested_start: "2026-01-08T21:00:00" });
    expect(posts).toEqual([]);
    expect(said()).toEqual([]);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(newSessionDialog()).not.toBeInTheDocument());
    await waitFor(() => expect(card()).toHaveFocus());
  });

  it("moves focus on once scheduling has settled the request", async () => {
    const user = await pickAnother();
    fireEvent.change(screen.getByLabelText("Start time"), { target: { value: "11:00" } });
    await user.click(button("Next step")!);
    await user.click(button("Schedule session")!);
    await waitFor(() => expect(newSessionDialog()).not.toBeInTheDocument());
    await waitFor(() => expect(card()).not.toBeInTheDocument());
    await waitFor(() => expect(heading()).toHaveFocus());
    expect(posts).toEqual([
      { path: "/coaching_sessions", body: expect.objectContaining({ session_request_id: "sr-1" }) },
    ]);
    expect(requestReads).toBe(2);
    await settle();
    expect(said()).toEqual(["Scheduled · Caleb Bourg · Thursday, January 8 · 11:00 AM · 60 min"]);
  });

  it("refetches the requests and moves focus on when it's no longer open", async () => {
    const user = await pickAnother(() => {
      requests = [];
      return refuse(409, "session_request_not_pending")();
    });
    fireEvent.change(screen.getByLabelText("Start time"), { target: { value: "11:00" } });
    await user.click(button("Next step")!);
    await user.click(button("Schedule session")!);
    await waitFor(() => expect(card()).not.toBeInTheDocument());
    await waitFor(() => expect(heading()).toHaveFocus());
    expect(requestReads).toBe(2);
    expect(said()).toEqual(["This request is no longer open."]);
  });

  it("moves focus on when the card went away while it was open", async () => {
    const user = await pickAnother();
    requests = [];
    await liveUpdate();
    expect(card()).not.toBeInTheDocument();
    expect(newSessionDialog()).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(newSessionDialog()).not.toBeInTheDocument());
    await waitFor(() => expect(heading()).toHaveFocus());
  });
});

describe("someone who both coaches and is coached", () => {
  it("sees both cards, each doing its own thing", async () => {
    relationships = [CALEB, ANN];
    requests = [
      request(),
      request({ id: "sr-own", coaching_relationship_id: "rel-2", requester_id: "user-1", duration_minutes: 30 }),
    ];
    mockBackend();
    const user = await visit();
    const own = card("3:00 PM, 30 min, Ann Bell, session request, waiting for an answer")!;
    await user.click(own);
    expect(screen.getByRole("dialog", { name: "Your session request" })).toBeInTheDocument();
    expect(review()).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(card()!);
    expect(review()).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Your session request" })).not.toBeInTheDocument();
  });
});
