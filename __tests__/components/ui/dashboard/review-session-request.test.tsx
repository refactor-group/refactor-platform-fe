import "../../../test-utils/dashboard-mocks";
import { useEffect } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { DateTime } from "ts-luxon";
import { DashboardContainer } from "@/components/ui/dashboard/dashboard-container";
import { NewSessionDialogHost } from "@/components/ui/new-session/new-session-dialog-host";
import { Toaster } from "@/components/ui/sonner";
import { NewSessionDialogStoreProvider, useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import { WeekGridStoreProvider } from "@/lib/providers/week-grid-store-provider";
import type { NewSessionRequest } from "@/lib/stores/new-session-dialog-store";
import { toast } from "@/lib/toast";
import { server } from "@/test-utils/msw-server";
import { type CoachingRelationshipWithUserNames, RelationshipKind } from "@/types/coaching-relationship";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import { None, type Option, Some } from "@/types/option";
import {
  COACH_VIEWER,
  createMockCoachingSessionRequest,
  createMockRelationship,
  mockParticipants,
} from "../../../test-utils";
import { FreshCache, NAMES, refuse } from "../../../test-utils/move-requests";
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
} from "../../../test-utils/session-requests";

// The dashboard as user-1, with a request from Caleb to answer, against a mocked backend.

const ZONE = "America/Chicago";
const h = vi.hoisted(() => ({ wide: true }));

vi.unmock("@/lib/hooks/use-not-a-member-toast");
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: "user-1", canScheduleSessions: true, userSession: { id: "user-1", roles: [] } }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => ZONE, useProfileTimezone: () => ZONE }));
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
  useWeekSessions: () => ({ sessions: [], isLoading: false, isError: false, refresh: vi.fn() }),
  useAdjacentWeekSessions: () => ({ sessions: [], known: { from: NOW, to: NOW } }),
}));
vi.mock("@/lib/hooks/use-last-session", () => ({ useLastSession: () => None }));
vi.mock("@/lib/hooks/use-week-filter", () => ({
  useWeekFilter: () => ({ people: [], grouped: false, selected: None, select: vi.fn(), clear: vi.fn(), load: vi.fn() }),
}));

const request = createMockCoachingSessionRequest;
const CALEB = createMockRelationship(
  { viewer: COACH_VIEWER, reschedule_notice_hours: Some(24), default_coaching_session_duration_minutes: Some(45) },
  { coach: NAMES.coach, coachee: { first_name: "Caleb", last_name: "Bourg" } }
);
/** Who coaches the viewer. */
const ANN = requestableRelationship(
  {
    id: "rel-2",
    coach_id: "user-3",
    coachee_id: "user-1",
    default_coaching_session_duration_minutes: Some(30),
  },
  { coach: ANN_BELL, coachee: NAMES.coach }
);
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
  const open = useNewSessionDialogStore((s) => s.open);
  useEffect(() => {
    newSession = open.some ? Some(open.val.request) : None;
  }, [open]);
  return <NewSessionDialogHost />;
}

async function visit() {
  render(
    <>
      <Toaster theme="light" />
      <FreshCache>
        <NewSessionDialogStoreProvider>
          <WeekGridStoreProvider>
            <LiveUpdates />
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
const thursday = () => screen.getByRole("group", { name: "Thursday, January 8" });
const review = () => screen.queryByRole("dialog", { name: "Caleb asked for a session" });
const accept = () => button("Schedule Thu 3:00 PM")!;
const messageField = () => screen.getByLabelText("Message to Caleb (optional)");
const heading = () => screen.getByRole("heading", { name: "This week" });
const closed = () => waitFor(() => expect(review()).not.toBeInTheDocument());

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
  h.wide = true;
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

  it("shows in the phone's agenda, and opens Review there", async () => {
    h.wide = false;
    mockBackend();
    const user = await visit();
    await user.click(button("Thursday, January 8")!);
    expect(card()).not.toHaveClass("min-h-32");
    await user.click(card()!);
    expect(review()).toBeInTheDocument();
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
      expect.arrayContaining(["Decline…", "Choose another time…", "Schedule Thu 3:00 PM"])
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

describe("Choose another time…", () => {
  const newSessionDialog = () => screen.queryByRole("dialog", { name: "New session" });

  async function pickAnother(answer?: Answer) {
    const user = await openReview(answer);
    await user.click(button("Choose another time…")!);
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
      { path: "/coaching_sessions", body: expect.objectContaining({ coaching_session_request_id: "sr-1" }) },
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

  describe("moves focus to the week's heading, not Schedule session, once the reviewed card is gone", () => {
    const openAsBoth = () => {
      relationships = [CALEB, ANN];
      return openReview();
    };
    const expectHeading = async () => {
      await waitFor(() => expect(card()).not.toBeInTheDocument());
      await settle();
      expect(button("Schedule session")).toBeEnabled();
      expect(heading()).toHaveFocus();
    };

    it("after accepting", async () => {
      const user = await openAsBoth();
      await user.click(accept());
      await expectHeading();
    });

    it("after declining", async () => {
      const user = await openAsBoth();
      await user.click(button("Decline…")!);
      await user.click(button("Decline request")!);
      await expectHeading();
    });

    it("when the request goes while Review is open", async () => {
      await openAsBoth();
      requests = [];
      await liveUpdate();
      await expectHeading();
    });

    it("when the focused card goes", async () => {
      const user = await openAsBoth();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(card()).toHaveFocus());
      requests = [];
      await liveUpdate();
      await expectHeading();
    });

    it("after New session opened for it", async () => {
      const user = await openAsBoth();
      await user.click(button("Choose another time…")!);
      await waitFor(() => expect(screen.getByRole("dialog", { name: "New session" })).toBeInTheDocument());
      requests = [];
      await liveUpdate();
      await user.keyboard("{Escape}");
      await expectHeading();
    });
  });

  it("still moves focus from their own request to Schedule session", async () => {
    relationships = [CALEB, ANN];
    requests = [request({ coaching_relationship_id: "rel-2", requester_id: "user-1" })];
    mockBackend();
    const user = await visit();
    const own = card("3:00 PM, 60 min, Ann Bell, session request, waiting for an answer")!;
    await user.click(own);
    await user.click(button("Withdraw")!);
    await waitFor(() => expect(own).not.toBeInTheDocument());
    await waitFor(() => expect(button("Schedule session")).toHaveFocus());
  });
});
