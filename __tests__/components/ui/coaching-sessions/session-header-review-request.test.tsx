import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { delay, http, HttpResponse } from "msw";
import { DateTime } from "ts-luxon";
import { SessionHeaderMetaLine } from "@/components/ui/coaching-sessions/session-header-meta-line";
import { useCoachingSession } from "@/lib/api/coaching-sessions";
import { SessionHeaderControlsProvider } from "@/lib/contexts/session-header-controls-context";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import {
  NewSessionDialogStoreProvider,
  useNewSessionDialogStore,
} from "@/lib/providers/new-session-dialog-store-provider";
import { server } from "@/test-utils/msw-server";
import { type CoachingRelationshipWithUserNames, RelationshipKind } from "@/types/coaching-relationship";
import {
  COACH_VIEWER,
  COACHEE_VIEWER,
  COLLEAGUE_VIEWER,
  createMockRelationship,
  mockParticipants,
} from "../../../test-utils";
import { FreshCache, mark, MoreButton, NAMES, refuse, SESSION_URL } from "../../../test-utils/move-requests";

// The scheduler's mark, the Review dialog and its hooks together, against a mocked backend.

const ZONE = "America/Chicago";
const BASE = "http://localhost:4000";
const NOW = DateTime.fromISO("2026-08-17T15:00:00Z");
const START = DateTime.fromISO("2026-08-20T19:00:00Z");

const h = vi.hoisted(() => ({ userId: "user-1", toast: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.unmock("@/lib/hooks/use-not-a-member-toast");
vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: h.userId, userSession: { id: h.userId, roles: [] } }),
}));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/toast")>()),
  toast: Object.assign(h.toast, { success: h.success, error: h.error, dismiss: vi.fn() }),
}));
vi.mock("@/components/ui/coaching-sessions/session-header-profile-summary", () => ({
  SessionHeaderProfileSummary: () => null,
}));
vi.mock("@/components/ui/coaching-sessions/session-header-time-info", () => ({ SessionHeaderTimeInfo: () => null }));

const REQUEST = {
  id: "mr-1",
  coaching_session_id: "session-1",
  requester_id: "user-2",
  requested_start: "2026-08-20T20:00:00",
  note: "Dentist",
  status: "pending",
  created_at: "2026-08-17T14:00:00Z",
};
const RELATIONSHIP = createMockRelationship({ viewer: COACH_VIEWER }, NAMES);

/** What the backend holds. */
let session: Record<string, unknown>;
let own: unknown[];
let busyReads: URLSearchParams[];
let posts: { url: string; body: unknown }[];

const rawSession = (id: string, date: string, extra = {}) => ({
  id,
  coaching_relationship_id: "rel-1",
  date,
  duration_minutes: 60,
  title: null,
  created_at: "2026-08-01T00:00:00Z",
  updated_at: "2026-08-01T00:00:00Z",
  ...extra,
});

const priyaAt = (date: string) =>
  rawSession("s-priya", date, {
    relationship: { id: "rel-2", coach_id: "user-1", coachee_id: "user-3", organization_id: "org-2" },
    participants: mockParticipants("user-1", "user-3", RelationshipKind.Coaching, {
      coachee: { first_name: "Priya", last_name: "Raman" },
    }),
  });

type Answer = () => Response | Promise<Response>;
/** Answered, so the backend no longer sends the request. */
const settle: Answer = () => {
  session.move_request = null;
  return HttpResponse.json({ data: {} });
};
function mockBackend(answer: Answer = settle) {
  server.use(
    http.get(SESSION_URL, () =>
      session.cancelled ? refuse(410, "cancelled")() : HttpResponse.json({ data: session })
    ),
    http.get(`${BASE}/users/user-1/coaching_sessions`, ({ request }) => {
      busyReads.push(new URL(request.url).searchParams);
      return HttpResponse.json({ data: own });
    }),
    http.post(`${SESSION_URL}/move_requests/*`, async ({ request }) => {
      posts.push({ url: request.url, body: await request.json() });
      return answer();
    })
  );
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <FreshCache>
    <NewSessionDialogStoreProvider>
      <SessionHeaderControlsProvider>{children}</SessionHeaderControlsProvider>
    </NewSessionDialogStoreProvider>
  </FreshCache>
);

/** Stands in for the move dialog, and for a live update from the server. */
function Outside() {
  const open = useNewSessionDialogStore((s) => s.open);
  const refresh = useRefreshCoachingSessions();
  return (
    <>
      <button onClick={refresh}>Live update</button>
      {open.some && open.val.request.kind === "move" && (
        <button>Moving {open.val.request.session.id}</button>
      )}
    </>
  );
}

interface HeaderProps {
  relationship?: CoachingRelationshipWithUserNames;
  cancelled?: boolean;
  now?: DateTime;
}

function Header({ relationship = RELATIONSHIP, cancelled = false, now = NOW }: HeaderProps) {
  const { loadedCoachingSession, isError } = useCoachingSession("session-1");
  if (loadedCoachingSession.none) return null;
  return (
    <>
      <p>loaded</p>
      <SessionHeaderMetaLine
        session={loadedCoachingSession.val}
        relationship={relationship}
        other={relationship.participants[1]}
        otherPresent={false}
        state={{ kind: "idle" }}
        now={now}
        zone={ZONE}
        cancelled={cancelled || Boolean(isError)}
        organizationId="org-1"
      />
      <MoreButton />
      <Outside />
    </>
  );
}

async function renderHeader(props: HeaderProps = {}) {
  const view = render(<Header {...props} />, { wrapper });
  await screen.findByText("loaded");
  return view;
}

const dialog = () => screen.queryByRole("dialog", { name: "James asked for a new time" });
const button = (name: string) => screen.getByRole("button", { name });
const moveButton = () => button("Move to Thu 3:00 PM");
const startDecline = () => click("Decline…");
const messageField = () => screen.getByLabelText("Message to James (optional)");
const more = () => screen.getByRole("button", { name: "More", hidden: true });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name, hidden: true }));

async function openReview(answer?: Answer) {
  mockBackend(answer);
  const view = await renderHeader();
  mark()!.focus();
  fireEvent.click(mark()!);
  await screen.findByText("You have no other session booked at this time.");
  expect(dialog()).toHaveFocus();
  return view;
}

const liveUpdate = (change: Record<string, unknown>) => {
  Object.assign(session, change);
  click("Live update");
};

/** Every toast but the one that announces the request. */
const allToasts = () =>
  [h.toast, h.success, h.error]
    .flatMap((shown) => shown.mock.calls)
    .filter(([, options]) => options?.duration !== Infinity)
    .map(([message]) => message);
const closed = () => waitFor(() => expect(dialog()).not.toBeInTheDocument());

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.userId = "user-1";
  session = rawSession("session-1", "2026-08-20T19:00:00", { move_request: REQUEST });
  own = [];
  busyReads = [];
  posts = [];
});
afterEach(() => vi.restoreAllMocks());

describe("the scheduler's mark", () => {
  it.each([
    ["the coach", COACH_VIEWER],
    ["a colleague who may schedule", COLLEAGUE_VIEWER],
  ])("opens Review for %s", async (_, viewer) => {
    mockBackend();
    await renderHeader({ relationship: createMockRelationship({ viewer }, NAMES) });
    fireEvent.click(mark()!);
    expect(dialog()).toBeInTheDocument();
  });

  it("follows what the backend allows, not the coach's seat", async () => {
    mockBackend();
    await renderHeader({ relationship: createMockRelationship({ viewer: COACHEE_VIEWER }, NAMES) });
    expect(mark()).not.toBeInTheDocument();
  });

  it.each<[string, HeaderProps, unknown]>([
    ["a colleague session with no request", { relationship: createMockRelationship({ viewer: COLLEAGUE_VIEWER }) }, null],
    ["a declined request", {}, { ...REQUEST, status: "declined" }],
    ["a started session", { now: START }, REQUEST],
    ["a cancelled session", { cancelled: true }, REQUEST],
  ])("isn't shown for %s", async (_, props, moveRequest) => {
    session.move_request = moveRequest;
    mockBackend();
    await renderHeader(props);
    expect(mark()).not.toBeInTheDocument();
  });
});

describe("the scheduler's own calendar", () => {
  it("is read only once Review opens, from the day before to the requested day, in every organization", async () => {
    mockBackend();
    await renderHeader();
    await act(() => delay(20));
    expect(busyReads).toEqual([]);
    fireEvent.click(mark()!);
    expect(await screen.findByText("You have no other session booked at this time.")).toBeInTheDocument();
    expect(busyReads.map((params) => Object.fromEntries(params))).toEqual([
      expect.objectContaining({ from_date: "2026-08-19", to_date: "2026-08-20", tz: ZONE, include: "relationship" }),
    ]);
    expect(busyReads[0].has("organization_id")).toBe(false);
  });

  it("names an overlapping session, and never the one being moved", async () => {
    const priya = priyaAt("2026-08-20T20:30:00");
    own = [{ ...priya, id: "session-1" }, priya];
    mockBackend();
    await renderHeader();
    fireEvent.click(mark()!);
    expect(await screen.findByText("Overlaps with Priya, 3:30–4:30 PM")).toBeInTheDocument();
  });

  it("counts a session from the evening before that runs into the requested time", async () => {
    // Requested for 12:15 AM on Friday in Chicago; Priya's runs 11:30 PM to 12:30 AM.
    session.move_request = { ...REQUEST, requested_start: "2026-08-21T05:15:00" };
    own = [priyaAt("2026-08-21T04:30:00")];
    mockBackend();
    await renderHeader();
    fireEvent.click(mark()!);
    expect(await screen.findByText(/^Overlaps with Priya/)).toBeInTheDocument();
    expect(busyReads[0].get("from_date")).toBe("2026-08-20");
  });
});

describe("answering", () => {
  it("moves the session with the request on screen, says so without Undo, and refreshes", async () => {
    await openReview();
    fireEvent.click(moveButton());
    await closed();
    expect(posts).toEqual([{ url: `${SESSION_URL}/move_requests/mr-1/accept`, body: {} }]);
    await waitFor(() => expect(mark()).not.toBeInTheDocument());
    await waitFor(() => expect(more()).toHaveFocus());
    expect(allToasts()).toEqual(["Moved James to Thu, 3:00 PM · this session only"]);
  });

  it.each<[string, string, object]>([
    ["with a message, trimmed", "  In transit then \n", { note: "In transit then" }],
    ["without one", "", {}],
    ["with a blank one", " \n ", {}],
  ])("declines %s", async (_, typed, body) => {
    await openReview();
    startDecline();
    expect(messageField()).toHaveFocus();
    if (typed) fireEvent.change(messageField(), { target: { value: typed } });
    click("Decline request");
    await closed();
    expect(posts).toEqual([{ url: `${SESSION_URL}/move_requests/mr-1/decline`, body }]);
    await waitFor(() => expect(mark()).not.toBeInTheDocument());
    await waitFor(() => expect(more()).toHaveFocus());
    expect(h.success).toHaveBeenCalledWith("Request declined");
    expect(allToasts()).toHaveLength(1);
  });

  it("sends nothing on Back, and keeps what was typed", async () => {
    await openReview();
    startDecline();
    fireEvent.change(messageField(), { target: { value: "In transit" } });
    click("Back");
    expect(moveButton()).toBeEnabled();
    startDecline();
    expect(messageField()).toHaveValue("In transit");
    expect(posts).toEqual([]);
  });

  it("sends one answer for two quick clicks, even with another button pressed after", async () => {
    await openReview();
    const [move, another] = [moveButton(), button("Choose another time…")];
    act(() => {
      move.click();
      move.click();
      another.click();
    });
    await closed();
    expect(posts.map((p) => p.url)).toEqual([`${SESSION_URL}/move_requests/mr-1/accept`]);
  });

  it("isn't opened again by the mark that waits for the refetch", async () => {
    await openReview();
    let land = () => {};
    const landing = new Promise<void>((resolve) => (land = resolve));
    server.use(http.get(SESSION_URL, () => landing.then(() => HttpResponse.json({ data: session }))));
    fireEvent.click(moveButton());
    await closed();
    fireEvent.click(mark()!);
    expect(dialog()).not.toBeInTheDocument();
    land();
    await waitFor(() => expect(mark()).not.toBeInTheDocument());
    expect(allToasts()).toHaveLength(1);
  });

  it("opens a new request from its message while the last answer is still refetching", async () => {
    await openReview(refuse(409, "move_request_not_pending"));
    let land = () => {};
    const landing = new Promise<void>((resolve) => (land = resolve));
    server.use(
      http.get(SESSION_URL, () => landing.then(() => HttpResponse.json({ data: session })), { once: true })
    );
    fireEvent.click(moveButton());
    await closed();
    liveUpdate({ move_request: { ...REQUEST, id: "mr-2", requested_start: "2026-08-20T21:00:00" } });
    const message = () => h.toast.mock.calls.find(([text]) => String(text).includes("4:00"));
    await waitFor(() => expect(message()).toBeDefined());
    act(() => message()![1].action.onClick());
    expect(dialog()).toBeInTheDocument();
    land();
    await waitFor(() => expect(button("Move to Thu 4:00 PM")).toBeEnabled());
    expect(dialog()).toBeInTheDocument();
  });

  it("keeps only its own message when the live update lands before the reply", async () => {
    let reply = () => {};
    await openReview(async () => {
      session.move_request = null;
      await new Promise<void>((resolve) => (reply = resolve));
      return HttpResponse.json({ data: {} });
    });
    fireEvent.click(moveButton());
    await waitFor(() => expect(posts).toHaveLength(1));
    click("Live update");
    await waitFor(() => expect(mark()).not.toBeInTheDocument());
    expect(dialog()).toBeInTheDocument();
    reply();
    await closed();
    await waitFor(() => expect(allToasts()).toEqual(["Moved James to Thu, 3:00 PM · this session only"]));
  });

  it("returns focus to the mark when it's closed unanswered", async () => {
    await openReview();
    fireEvent.keyDown(dialog()!, { key: "Escape" });
    await closed();
    await waitFor(() => expect(mark()).toHaveFocus());
    expect(posts).toEqual([]);
    expect(allToasts()).toEqual([]);
  });
});

describe("a refused answer", () => {
  it.each<[string, string, string, boolean]>([
    ["Move to Thu 3:00 PM", "move_request_not_pending", "This request is no longer open.", false],
    ["Move to Thu 3:00 PM", "session_started", "This session has already started.", false],
    ["Move to Thu 3:00 PM", "requested_time_passed", "That time has already passed.", true],
    ["Move to Thu 3:00 PM", "boom", "Couldn't move the session · Try again", true],
  ])("%s, %s: explains it", async (name, reason, message, stays) => {
    await openReview(refuse(409, reason));
    const reads = vi.fn();
    server.events.on("request:start", ({ request }) => {
      if (request.method === "GET" && request.url === SESSION_URL) reads();
    });
    click(name);
    await waitFor(() => expect(allToasts()).toEqual([message]));
    expect(h.error).toHaveBeenCalledWith(message);
    if (stays) {
      expect(dialog()).toBeInTheDocument();
      expect(moveButton()).toBeEnabled();
    } else await closed();
    if (reason === "boom") expect(reads).not.toHaveBeenCalled();
    else await waitFor(() => expect(reads).toHaveBeenCalled());
    server.events.removeAllListeners();
    const logged = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(logged).toContain("a move request:");
    expect(logged).not.toContain("Dentist");
  });

  it("keeps the message when declining fails, and never logs it", async () => {
    await openReview(refuse(500, "boom"));
    startDecline();
    fireEvent.change(messageField(), { target: { value: "In transit" } });
    click("Decline request");
    await waitFor(() => expect(allToasts()).toEqual(["Couldn't decline the request · Try again"]));
    expect(messageField()).toHaveValue("In transit");
    await waitFor(() => expect(button("Decline request")).toBeEnabled());
    expect(vi.mocked(console.error).mock.calls.flat().join(" ")).not.toContain("transit");
  });

  it.each([
    ["user-2", "James Lee"],
    ["user-1", "Jim Hodapp"],
  ])("names whoever left the organization (%s)", async (user_id, name) => {
    await openReview(refuse(409, "participant_not_a_member", { user_id, organization_id: "org-1" }));
    fireEvent.click(moveButton());
    await closed();
    expect(allToasts()).toEqual([`${name} is no longer in this organization · Ask an admin to add ${name} back`]);
  });

  it("leaves a cancelled session to the page's banner", async () => {
    await openReview(() => {
      session.cancelled = true;
      return refuse(410, "cancelled")();
    });
    fireEvent.click(moveButton());
    await closed();
    await waitFor(() => expect(mark()).not.toBeInTheDocument());
    expect(allToasts()).toEqual([]);
  });
});

describe("a request that changes while Review is open", () => {
  it("closes when it's replaced, even with a message typed, and reviews the new one next", async () => {
    await openReview();
    startDecline();
    fireEvent.change(messageField(), { target: { value: "In transit" } });
    liveUpdate({ move_request: { ...REQUEST, id: "mr-2", requested_start: "2026-08-20T21:00:00" } });
    await closed();
    expect(allToasts()).toEqual(["James changed this request."]);
    await waitFor(() => expect(mark()).toHaveFocus());
    fireEvent.click(mark()!);
    fireEvent.click(await screen.findByRole("button", { name: "Move to Thu 4:00 PM" }));
    await waitFor(() => expect(posts.map((p) => p.url)).toEqual([`${SESSION_URL}/move_requests/mr-2/accept`]));
  });

  it.each<[string, Record<string, unknown>, string[]]>([
    ["withdrawn or answered elsewhere", { move_request: null }, ["This request is no longer open."]],
    // The page explains a cancelled session.
    ["gone with a cancelled session", { cancelled: true }, []],
  ])("closes when it's %s", async (_, change, messages) => {
    await openReview();
    liveUpdate(change);
    await closed();
    expect(allToasts()).toEqual(messages);
    await waitFor(() => expect(more()).toHaveFocus());
  });

  it("stays open through a refetch of the same request", async () => {
    await openReview();
    liveUpdate({ title: "Finding a rhythm" });
    expect(await screen.findByText("Finding a rhythm")).toBeInTheDocument();
    expect(dialog()).toBeInTheDocument();
    expect(allToasts()).toEqual([]);
  });

  it("closes once the session starts", async () => {
    const { rerender } = await openReview();
    rerender(<Header now={START} />);
    await closed();
    expect(allToasts()).toEqual(["This session has already started."]);
  });

});

describe("Choose another time…", () => {
  it("opens the move dialog for this session from ⋯, leaving the request open", async () => {
    await openReview();
    click("Choose another time…");
    await closed();
    expect(await screen.findByRole("button", { name: "Moving session-1" })).toBeInTheDocument();
    expect(posts).toEqual([]);
    expect(mark()).toBeInTheDocument();
    // The move dialog returns focus to what had it when it opened.
    expect(more()).toHaveFocus();
    expect(allToasts()).toEqual([]);
  });
});
