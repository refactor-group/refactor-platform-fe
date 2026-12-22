import { StrictMode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { DateTime } from "ts-luxon";
import { SessionHeaderMetaLine } from "@/components/ui/coaching-sessions/session-header-meta-line";
import { Toaster } from "@/components/ui/sonner";
import { useCoachingSession } from "@/lib/api/coaching-sessions";
import { SessionHeaderControlsProvider } from "@/lib/contexts/session-header-controls-context";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { NewSessionDialogStoreProvider } from "@/lib/providers/new-session-dialog-store-provider";
import { toast } from "@/lib/toast";
import { server } from "@/test-utils/msw-server";
import { COACH_VIEWER, COACHEE_VIEWER, createMockRelationship } from "../../../test-utils";
import { FreshCache, mark, MoreButton, NAMES, SESSION_URL } from "../../../test-utils/move-requests";

// The message that goes with the header's mark, and the answers it brings, with real toasts and a mocked backend.

const START = DateTime.fromISO("2026-08-20T19:00:00Z");
const h = vi.hoisted(() => ({ userId: "user-1" }));
vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) => select({ userId: h.userId, userSession: { id: h.userId } }),
}));
vi.mock("@/lib/hooks/use-current-coaching-session", () => ({ useCurrentCoachingSession: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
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
  note: null,
  status: "pending",
  created_at: "2026-08-17T14:00:00Z",
};

/** What the backend holds. */
let request: object | null;
let sessionDate: string;
let seen: string[];
let seenStatus: number;

function LiveUpdate() {
  return <button onClick={useRefreshCoachingSessions()}>Live update</button>;
}

interface HeaderProps {
  now?: DateTime;
  cancelled?: boolean;
  zone?: string;
}

function Header({ now = START.minus({ days: 3 }), cancelled = false, zone = "America/Chicago" }: HeaderProps) {
  const { loadedCoachingSession: session } = useCoachingSession("session-1");
  const relationship = createMockRelationship({ viewer: h.userId === "user-1" ? COACH_VIEWER : COACHEE_VIEWER }, NAMES);
  if (session.none) return null;
  return (
    <SessionHeaderControlsProvider>
      <p>loaded</p>
      <SessionHeaderMetaLine
        session={session.val}
        relationship={relationship}
        other={relationship.participants[0]}
        otherPresent={false}
        state={{ kind: "idle" }}
        now={now}
        zone={zone}
        cancelled={cancelled}
        organizationId="org-1"
      />
      <MoreButton />
      <LiveUpdate />
    </SessionHeaderControlsProvider>
  );
}

const page = (props: HeaderProps) => (
  <StrictMode>
    <Toaster theme="light" />
    <FreshCache>
      <NewSessionDialogStoreProvider>
        <Header {...props} />
      </NewSessionDialogStoreProvider>
    </FreshCache>
  </StrictMode>
);

/** Opens the page as someone; unmounting it leaves the page. */
async function visit(userId: "user-1" | "user-2", props: HeaderProps = {}) {
  h.userId = userId;
  const view = render(page(props));
  await screen.findByText("loaded");
  await settle();
  return { ...view, change: (next: HeaderProps) => view.rerender(page(next)) };
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)));
const liveUpdate = (next: object | null) => {
  request = next;
  fireEvent.click(screen.getByRole("button", { name: "Live update", hidden: true }));
};
const message = () => document.querySelector("[data-sonner-toast]:not([data-removed='true']) [data-kind='neutral']");
const inMessage = (name: string) =>
  [...message()!.querySelectorAll("button")].find((button) => button.textContent === name)!;
const gone = () => waitFor(() => expect(message()).toBeNull());

// jsdom has no PointerEvent, so fireEvent.pointer* would drop clientX.
const pointer = (type: string, clientX: number) =>
  fireEvent(message()!, new MouseEvent(type, { bubbles: true, clientX, clientY: 100 }));
const CLOSINGS: [string, () => void][] = [
  ["a click", () => fireEvent.click(message()!)],
  ["Escape", () => fireEvent.keyDown(window, { key: "Escape" })],
  [
    "a swipe",
    () => {
      pointer("pointerdown", 100);
      pointer("pointermove", 250);
      pointer("pointerup", 250);
    },
  ],
];

afterEach(() => vi.restoreAllMocks());
beforeEach(() => {
  toast.dismiss();
  sessionStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  request = REQUEST;
  sessionDate = "2026-08-20T19:00:00";
  seen = [];
  seenStatus = 204;
  server.use(
    http.get(SESSION_URL, () =>
      HttpResponse.json({
        data: { id: "session-1", coaching_relationship_id: "rel-1", date: sessionDate, duration_minutes: 60, move_request: request },
      })
    ),
    http.get("http://localhost:4000/users/user-1/coaching_sessions", () => HttpResponse.json({ data: [] })),
    http.post(`${SESSION_URL}/move_requests/:id/seen`, ({ params }) => {
      seen.push(String(params.id));
      if (seenStatus === 204) request = null;
      return new HttpResponse(null, { status: seenStatus });
    })
  );
});

describe("the scheduler's message", () => {
  const TEXT = "James asked to move this session to Thu, Aug 20 at 3:00 PM.";
  const review = () => screen.queryByRole("dialog", { name: "James asked for a new time" });

  it.each(CLOSINGS)("is hidden for this tab by %s, leaving the mark", async (_, close) => {
    const { unmount } = await visit("user-1");
    expect(message()).toHaveTextContent(TEXT);
    close();
    await gone();
    expect(mark()).toBeInTheDocument();
    unmount();
    await visit("user-1");
    expect(message()).toBeNull();
    liveUpdate({ ...REQUEST, id: "mr-2" });
    await waitFor(() => expect(message()).toHaveTextContent(TEXT));
  });

  it.each([
    ["the message", () => fireEvent.click(inMessage("Review"))],
    ["the mark", () => fireEvent.click(mark()!)],
  ])("goes for good once Review is opened from %s", async (_, open) => {
    await visit("user-1");
    open();
    expect(review()).toBeInTheDocument();
    await gone();
    fireEvent.keyDown(review()!, { key: "Escape" });
    await waitFor(() => expect(mark()).toHaveFocus());
    await settle();
    expect(message()).toBeNull();
  });

  it("goes when the page is left unread, and returns with it", async () => {
    const { unmount } = await visit("user-1");
    unmount();
    render(<Toaster theme="light" />);
    await settle();
    expect(message()).toBeNull();
    await visit("user-1");
    expect(message()).toHaveTextContent(TEXT);
  });

  it("goes when the request is answered or withdrawn", async () => {
    await visit("user-1");
    liveUpdate(null);
    await gone();
  });

  it.each<[string, HeaderProps]>([
    ["starts", { now: START }],
    ["is cancelled", { cancelled: true }],
  ])("goes when the session %s", async (_, props) => {
    const { change } = await visit("user-1");
    change(props);
    await gone();
    expect(mark()).not.toBeInTheDocument();
  });

  it("stays through a refetch, and gives way to a changed request", async () => {
    await visit("user-1");
    const shown = message();
    liveUpdate({ ...REQUEST });
    await settle();
    expect(message()).toBe(shown);
    liveUpdate({ ...REQUEST, id: "mr-2", requested_start: "2026-08-20T21:00:00" });
    await waitFor(() => expect(message()).toHaveTextContent("Thu, Aug 20 at 4:00 PM"));
  });
});

describe.each([
  ["accepted", "accepted", "Jim moved this session to Thu, Aug 20 at 3:00 PM, as you asked."],
  ["declined", "declined", "Jim declined your request to move this session to Thu, Aug 20 at 3:00 PM."],
  ["moved", "lapsed", "Jim moved this session to Thu, Aug 20 at 2:00 PM instead."],
])("a request that was %s", (status, wireStatus, text) => {
  const answered = { ...REQUEST, status: wireStatus };
  const openMark = () => userEvent.click(mark(status)!);
  const popover = () => screen.queryByRole("dialog", { name: "Your request for a new time" });
  beforeEach(() => {
    request = answered;
    if (status === "accepted") sessionDate = REQUEST.requested_start;
  });

  it("says the same in the message and the mark's popover", async () => {
    await visit("user-2");
    expect(message()).toHaveTextContent(text);
    await openMark();
    expect(popover()).toHaveTextContent(text);
  });

  it.each([
    ["the message", async () => void fireEvent.click(inMessage("OK"))],
    [
      "the popover",
      async () => {
        await openMark();
        await userEvent.click([...popover()!.querySelectorAll("button")].at(-1)!);
      },
    ],
  ])("is marked seen once by OK in %s, which clears both", async (_, pressOk) => {
    await visit("user-2");
    await pressOk();
    await gone();
    await waitFor(() => expect(mark(status)).not.toBeInTheDocument());
    await settle();
    expect(seen).toEqual(["mr-1"]);
  });

  it.each(CLOSINGS)("keeps its mark, unseen, when %s closes the message", async (_, close) => {
    const { unmount } = await visit("user-2");
    close();
    await gone();
    unmount();
    await visit("user-2");
    expect(message()).toBeNull();
    expect(mark(status)).toBeInTheDocument();
    expect(seen).toEqual([]);
  });

  it("gives way to a new request", async () => {
    await visit("user-2");
    liveUpdate({ ...REQUEST, id: "mr-2" });
    await gone();
    expect(mark("requested")).toBeInTheDocument();
    expect(mark(status)).not.toBeInTheDocument();
  });

  it.each<[string, "user-1" | "user-2", HeaderProps]>([
    ["to the coach", "user-1", {}],
    ["once the session has started", "user-2", { now: START.plus({ hours: 1 }) }],
    ["for a cancelled session", "user-2", { cancelled: true }],
  ])("isn't shown %s", async (_, userId, props) => {
    await visit(userId, props);
    expect(mark(status)).not.toBeInTheDocument();
    expect(message()).toBeNull();
  });

  it("keeps its mark when marking it seen fails, logging only the reason", async () => {
    seenStatus = 500;
    await visit("user-2");
    fireEvent.click(inMessage("OK"));
    await waitFor(() =>
      expect(console.error).toHaveBeenCalledWith("Failed to mark an answered request seen:", "other")
    );
    expect(mark(status)).toBeInTheDocument();
  });
});

it("drops an acceptance once the session moves again", async () => {
  sessionDate = REQUEST.requested_start;
  await visit("user-2");
  liveUpdate({ ...REQUEST, status: "accepted" });
  await waitFor(() => expect(mark("accepted")).toBeInTheDocument());
  sessionDate = "2026-08-21T15:00:00";
  liveUpdate({ ...REQUEST, status: "accepted" });
  await gone();
  expect(mark("accepted")).not.toBeInTheDocument();
});

it("brings the session up to date after OK, which can cut off a refetch", async () => {
  request = { ...REQUEST, status: "declined" };
  await visit("user-2");
  sessionDate = "2026-08-21T19:00:00";
  fireEvent.click(inMessage("OK"));
  expect(await screen.findByText(/Aug 21/)).toBeInTheDocument();
});

it("follows a change of time zone, and stays closed after one", async () => {
  const { change } = await visit("user-1");
  expect(message()).toHaveTextContent("at 3:00 PM");
  change({ zone: "Europe/London" });
  await waitFor(() => expect(message()).toHaveTextContent("at 9:00 PM"));
  fireEvent.click(message()!);
  await gone();
  change({ zone: "America/Chicago" });
  await settle();
  expect(message()).toBeNull();
});

it("still opens Review when the tab's storage is blocked", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
  await visit("user-1");
  await userEvent.click(mark("requested")!);
  expect(await screen.findByRole("dialog", { name: /asked for a new time/ })).toBeInTheDocument();
  await gone();
});

it("shows the coach's message with a decline as literal text", async () => {
  const note = "<b>In transit</b> then\nhttps://example.com/x";
  request = { ...REQUEST, status: "declined", answer_note: note };
  await visit("user-2");
  expect(screen.getByText(/declined your request/, { selector: "span" }).textContent).toBe(
    'Jim declined your request to move this session to Thu, Aug 20 at 3:00\u00a0PM.\n"<b>In transit</b> then https://example.com/x"'
  );
  await userEvent.click(mark("declined")!);
  const box = screen.getByRole("blockquote");
  expect(box.textContent).toBe(note);
  expect(box.children).toHaveLength(0);
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});
