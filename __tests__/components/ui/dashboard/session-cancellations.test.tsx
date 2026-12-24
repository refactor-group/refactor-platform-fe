import "../../../test-utils/backend-url";
import { fireEvent, render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { SWRConfig } from "swr";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionCancellations } from "@/components/ui/dashboard/session-cancellations";
import { Toaster } from "@/components/ui/sonner";
import { CancelReason } from "@/lib/api/coaching-session-errors";
import { toast } from "@/lib/toast";
import { server } from "@/test-utils/msw-server";
import type { CoachingSessionCancellation } from "@/types/coaching-session-cancellation";
import { type Option, None, Some } from "@/types/option";
import { FreshCache, refuse } from "../../../test-utils/move-requests";
import { BASE, held, requestableRelationship, said, settle, toasts } from "../../../test-utils/session-requests";

vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) => select({ userId: "user-2" }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => "America/Chicago" }));

const canceled = (overrides: Partial<CoachingSessionCancellation> = {}): CoachingSessionCancellation => ({
  id: "c-1",
  coaching_relationship_id: "rel-1",
  cancelled_by_user_id: "user-1",
  reason: CancelReason.Cancelled,
  session_start: "2026-01-08T21:00:00",
  ...overrides,
});
const ONE = "Jim canceled your session on Thu, Jan 8 at 3:00 PM.";
const SERIES = "Jim canceled your recurring sessions, starting with Mon, Jan 12 at 3:00 PM.";

let reads: string[];
let posts: string[];

/** Sends what hasn't been marked seen. */
function mockBackend(cancellations: CoachingSessionCancellation[]) {
  server.use(
    http.get(`${BASE}/users/user-2/coaching_session_cancellations`, ({ request }) => {
      reads.push(new URL(request.url).search);
      return HttpResponse.json({ data: cancellations.filter((c) => !posts.some((path) => path.includes(c.id))) });
    }),
    http.post(`${BASE}/*`, ({ request }) => {
      posts.push(new URL(request.url).pathname);
      return new HttpResponse(null, { status: 204 });
    })
  );
}

const tree = (organizationId: Option<string> = Some("org-1"), shown = true, relationships = [requestableRelationship()], waits = false) => (
  <>
    <Toaster theme="light" />
    <FreshCache>
      {shown && <SessionCancellations organizationId={organizationId} relationships={relationships} held={waits} />}
    </FreshCache>
  </>
);
const okIn = (text: string) =>
  within(toasts()[said().indexOf(text)]).getByRole("button", { name: "OK" });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  toast.dismiss();
  sessionStorage.clear();
  reads = [];
  posts = [];
});

describe("SessionCancellations", () => {
  it("says who canceled what, and OK on one marks only that one seen", async () => {
    mockBackend([
      canceled(),
      canceled({ id: "c-2", reason: CancelReason.SeriesCancelled, session_start: "2026-01-12T21:00:00" }),
    ]);
    const { rerender } = render(tree());
    await waitFor(() => expect([...said()].sort()).toEqual([SERIES, ONE].sort()));
    expect(reads).toEqual(["?organization_id=org-1"]);

    await userEvent.setup().click(okIn(ONE));
    await waitFor(() => expect(posts).toEqual(["/coaching_session_cancellations/c-1/seen"]));
    await settle();
    expect(said()).toEqual([SERIES]);

    // Coming back shows the cached list first, and a new tab wouldn't know the message was closed.
    server.use(http.get(`${BASE}/users/user-2/coaching_session_cancellations`, () => new Promise<Response>(() => {})));
    rerender(tree(Some("org-1"), false));
    sessionStorage.clear();
    rerender(tree());
    await settle();
    expect(said()).toEqual([SERIES]);
  });

  it("names nobody when whoever canceled is no longer in the relationship", async () => {
    mockBackend([canceled({ cancelled_by_user_id: "user-9" })]);
    render(tree());
    await waitFor(() => expect(said()).toEqual(["Your session on Thu, Jan 8 at 3:00 PM was canceled."]));
  });

  it("isn't marked seen by closing it", async () => {
    mockBackend([canceled()]);
    render(tree());
    await waitFor(() => expect(said()).toEqual([ONE]));
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(said()).toEqual([]));
    expect(posts).toEqual([]);
  });

  it.each([
    ["an older backend's 404", 404, false],
    ["a server error", 500, true],
  ])("says nothing after %s, and asks again only if that can help", async (_, status, retries) => {
    const read = vi.fn(refuse(status, "boom"));
    server.use(http.get(`${BASE}/users/user-2/coaching_session_cancellations`, read));
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, errorRetryInterval: 5 }}>
        <Toaster theme="light" />
        <SessionCancellations organizationId={Some("org-1")} relationships={[requestableRelationship()]} held={false} />
      </SWRConfig>
    );
    await waitFor(() => expect(read).toHaveBeenCalled());
    await settle();
    await settle();
    expect(said()).toEqual([]);
    expect(read.mock.calls.length > 1).toBe(retries);
  });

  /** Holds the reads that `isHeld` picks; each `land` answers one with what's canceled then. */
  const answering = (listFor: (query: string) => CoachingSessionCancellation[], isHeld: (query: string) => boolean) => {
    const landings: (() => void)[] = [];
    server.use(
      http.get(`${BASE}/users/user-2/coaching_session_cancellations`, async ({ request }) => {
        const query = new URL(request.url).search;
        const list = listFor(query);
        if (isHeld(query)) await new Promise<void>((land) => landings.push(land));
        return HttpResponse.json({ data: list });
      })
    );
    return landings;
  };

  it("still shows one canceled while another is being marked seen", async () => {
    const SECOND = "Jim canceled your session on Fri, Jan 9 at 3:00 PM.";
    let list = [canceled()];
    let hold = false;
    const { landing, land } = held();
    mockBackend([]);
    server.use(
      http.post(`${BASE}/*`, async () => {
        await landing;
        list = list.filter((c) => c.id !== "c-1");
        return new HttpResponse(null, { status: 204 });
      })
    );
    const landings = answering(() => list, () => hold);
    render(tree());
    await waitFor(() => expect(said()).toEqual([ONE]));
    await userEvent.setup().click(okIn(ONE));
    list = [canceled(), canceled({ id: "c-2", session_start: "2026-01-09T21:00:00" })];
    hold = true;
    fireEvent.focus(window);
    fireEvent(document, new Event("visibilitychange"));
    await settle();
    hold = false;
    land();
    await settle();
    landings.forEach((answer) => answer());
    await waitFor(() => expect(said()).toEqual([SECOND]));
  });

  it("still shows another organization's when the viewer switches before OK is saved", async () => {
    const { landing, land } = held();
    mockBackend([]);
    server.use(http.post(`${BASE}/*`, () => landing.then(() => new HttpResponse(null, { status: 204 }))));
    let hold = true;
    const landings = answering(
      (query) => (query.includes("org-2") ? [canceled({ id: "c-9", session_start: "2026-01-09T21:00:00" })] : [canceled()]),
      (query) => hold && query.includes("org-2")
    );
    const { rerender } = render(tree());
    await waitFor(() => expect(said()).toEqual([ONE]));
    await userEvent.setup().click(okIn(ONE));
    rerender(tree(Some("org-2")));
    await settle();
    hold = false;
    land();
    await settle();
    landings.forEach((answer) => answer());
    await waitFor(() => expect(said()).toEqual(["Jim canceled your session on Fri, Jan 9 at 3:00 PM."]));
  });

  it("waits for the relationships, so it never shows without the name", async () => {
    mockBackend([canceled()]);
    const { rerender } = render(tree(Some("org-1"), true, []));
    await settle();
    expect(said()).toEqual([]);
    rerender(tree());
    await waitFor(() => expect(said()).toEqual([ONE]));
  });

  it("waits for an open dialog to close", async () => {
    mockBackend([canceled()]);
    const { rerender } = render(tree(Some("org-1"), true, [requestableRelationship()], true));
    await settle();
    expect(said()).toEqual([]);
    rerender(tree());
    await waitFor(() => expect(said()).toEqual([ONE]));
  });

  it("reads nothing without an organization", async () => {
    mockBackend([canceled()]);
    render(tree(None));
    await settle();
    expect(reads).toEqual([]);
  });
});
