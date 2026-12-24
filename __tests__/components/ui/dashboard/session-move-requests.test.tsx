import { useEffect, useState } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { SessionMoveRequests } from "@/components/ui/dashboard/session-move-requests";
import { Toaster } from "@/components/ui/sonner";
import { useSessionMoveRequests } from "@/lib/hooks/use-session-move-requests";
import { NewSessionDialogStoreProvider, useNewSessionDialogStore } from "@/lib/providers/new-session-dialog-store-provider";
import { toast } from "@/lib/toast";
import { server } from "@/test-utils/msw-server";
import { Some } from "@/types/option";
import { COACH_VIEWER, COACHEE_VIEWER, createMockRelationship } from "../../../test-utils";
import { FreshCache, NAMES, refuse } from "../../../test-utils/move-requests";
import { BASE, held, liveUpdate, LiveUpdates, NOW, said, settle } from "../../../test-utils/session-requests";

// The dashboard's messages about moving sessions, against a mocked backend. James (user-2) is coached by Jim (user-1).

const h = vi.hoisted(() => ({ userId: "user-1" }));
vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: h.userId, userSession: { id: h.userId, roles: [] } }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => "America/Chicago" }));

const REQUEST = {
  id: "mr-1",
  coaching_session_id: "session-1",
  requester_id: "user-2",
  requested_start: "2026-01-09T21:00:00",
  note: "Dentist",
  answer_note: null as string | null,
  status: "pending",
  created_at: "2026-01-06T14:00:00Z",
};
const session = (extra = {}) => ({
  id: "session-1",
  coaching_relationship_id: "rel-1",
  organization_id: "org-1",
  date: "2026-01-08T21:00:00",
  duration_minutes: 60,
  title: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  move_request: REQUEST,
  ...extra,
});

let sessions: ReturnType<typeof session>[];
let posts: { path: string; body: unknown }[];
const returnFocus = vi.fn();

function Moving() {
  const open = useNewSessionDialogStore((s) => s.open);
  if (open.none || open.val.request.kind !== "move") return null;
  const { id, duration_minutes: minutes } = open.val.request.session;
  return <p>{`Moving ${id}, ${minutes} minutes`}</p>;
}

/** What was open at each render, to catch a gap between two dialogs. */
let states: { reviewing: boolean; moving: boolean }[];
let rerenderAt: (now: typeof NOW) => void;

function Dashboard({ held }: { held: boolean }) {
  const [now, setNow] = useState(NOW);
  useEffect(() => {
    rerenderAt = setNow;
  }, []);
  const viewer = h.userId === "user-1" ? COACH_VIEWER : COACHEE_VIEWER;
  const [relationships] = useState([createMockRelationship({ viewer }, NAMES)]);
  const moves = useSessionMoveRequests({ organizationId: Some("org-1"), relationships, now, returnFocus });
  const moving = useNewSessionDialogStore((s) => s.open.some);
  states.push({ reviewing: moves.reviewing, moving });
  return <SessionMoveRequests {...moves} now={now} held={held} />;
}

async function visit(userId = "user-1", held = false) {
  h.userId = userId;
  render(
    <>
      <Toaster theme="light" />
      <FreshCache>
        <NewSessionDialogStoreProvider>
          <LiveUpdates />
          <Moving />
          <Dashboard held={held} />
        </NewSessionDialogStoreProvider>
      </FreshCache>
    </>
  );
  await settle();
  await settle();
  return userEvent.setup();
}

const ASKED = "James asked to move your session on Thu, Jan 8 at 3:00 PM to Fri, Jan 9 at 3:00 PM.";
const review = () => screen.queryByRole("dialog", { name: "James asked for a new time" });
const openReview = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Review" }));
  await waitFor(() => expect(review()).toBeInTheDocument());
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW.toJSDate());
  toast.dismiss();
  sessionStorage.clear();
  returnFocus.mockClear();
  sessions = [session()];
  posts = [];
  states = [];
  server.use(
    http.get(`${BASE}/users/:id/coaching_sessions`, () => HttpResponse.json({ data: sessions })),
    http.post(`${BASE}/coaching_sessions/*`, async ({ request }) => {
      posts.push({ path: new URL(request.url).pathname, body: await request.json().catch(() => null) });
      sessions = [session({ move_request: null })];
      return HttpResponse.json({ data: {} });
    })
  );
});
afterEach(() => void vi.useRealTimers());

describe("a request to move a session, on the dashboard", () => {
  it("tells whoever schedules, and moves the session from Review", async () => {
    const user = await visit();
    expect(said()).toEqual([ASKED]);
    await openReview(user);
    await settle();
    expect(said()).not.toContain(ASKED);
    await user.click(screen.getByRole("button", { name: /^Move to/ }));
    await waitFor(() => expect(review()).not.toBeInTheDocument());
    expect(posts.map((p) => p.path)).toEqual(["/coaching_sessions/session-1/move_requests/mr-1/accept"]);
    await waitFor(() => expect(said()).toEqual([expect.stringMatching(/^Moved James/)]));
    expect(returnFocus).toHaveBeenCalled();
  });

  it("appears with a live update", async () => {
    sessions = [session({ move_request: null })];
    await visit();
    expect(said()).toEqual([]);
    sessions = [session()];
    await liveUpdate();
    expect(said()).toEqual([ASKED]);
  });

  it("opens the move dialog to choose another time", async () => {
    const user = await visit();
    await openReview(user);
    await user.click(screen.getByRole("button", { name: "Choose another time…" }));
    expect(await screen.findByText("Moving session-1, 60 minutes")).toBeInTheDocument();
    // An email's link waits on these, so it can't open its own Review in between.
    const opened = states.findIndex((s) => s.reviewing);
    expect(states.slice(opened).every((s) => s.reviewing || s.moving)).toBe(true);
  });

  it.each([
    ["withdrawn", () => [session({ move_request: null })]],
    ["gone with its session", () => []],
  ])("closes Review and says so once it's %s", async (_, next) => {
    const user = await visit();
    await openReview(user);
    sessions = next();
    await liveUpdate();
    await waitFor(() => expect(review()).not.toBeInTheDocument());
    await waitFor(() => expect(said()).toEqual(["This request is no longer open."]));
  });

  it("picks another time with the session as it is now", async () => {
    const user = await visit();
    sessions = [session({ duration_minutes: 90 })];
    await liveUpdate();
    await openReview(user);
    await user.click(screen.getByRole("button", { name: "Choose another time…" }));
    expect(await screen.findByText("Moving session-1, 90 minutes")).toBeInTheDocument();
  });

  it("keeps Review open past midnight, while the next day's list loads", async () => {
    const user = await visit();
    await openReview(user);
    const { landing, land } = held();
    server.use(
      http.get(`${BASE}/users/:id/coaching_sessions`, async () => {
        await landing;
        return HttpResponse.json({ data: sessions });
      })
    );
    act(() => rerenderAt(NOW.plus({ days: 1 })));
    await settle();
    expect(review()).toBeInTheDocument();
    land();
    await settle();
    expect(review()).toBeInTheDocument();
    expect(said()).toEqual([]);
  });

  it.each([
    ["cancelled", "This session was canceled."],
    ["rescheduled_away", "This session was removed when its series was rescheduled."],
  ])("says why when an answer finds the session %s", async (reason, text) => {
    server.use(http.post(`${BASE}/coaching_sessions/*`, refuse(410, reason)));
    const user = await visit();
    await openReview(user);
    await user.click(screen.getByRole("button", { name: /^Move to/ }));
    await waitFor(() => expect(review()).not.toBeInTheDocument());
    await waitFor(() => expect(said()).toContain(text));
  });

  it("waits while another dialog is open", async () => {
    await visit("user-1", true);
    expect(said()).toEqual([]);
  });

  it("says nothing to the person waiting", async () => {
    await visit("user-2");
    expect(said()).toEqual([]);
  });

  it.each([
    [
      "declined",
      { move_request: { ...REQUEST, status: "declined", answer_note: "Away then" } },
      'Jim declined your request to move your session on Thu, Jan 8 at 3:00 PM to Fri, Jan 9 at 3:00 PM.\n"Away then"',
    ],
    [
      "accepted",
      { date: REQUEST.requested_start, move_request: { ...REQUEST, status: "accepted" } },
      "Jim moved your session to Fri, Jan 9 at 3:00 PM, as you asked.",
    ],
    [
      "settled at another time",
      { date: "2026-01-12T21:00:00", move_request: { ...REQUEST, status: "lapsed" } },
      "Jim moved your session to Mon, Jan 12 at 3:00 PM instead.",
    ],
  ])("tells the person who asked when it's %s, until they say OK", async (_, extra, text) => {
    sessions = [session(extra)];
    const user = await visit("user-2");
    expect(said()).toEqual([text]);
    await user.click(screen.getByRole("button", { name: "OK" }));
    await waitFor(() => expect(posts.map((p) => p.path)).toEqual(["/coaching_sessions/session-1/move_requests/mr-1/seen"]));
    await settle();
    expect(said()).toEqual([]);
  });
});
