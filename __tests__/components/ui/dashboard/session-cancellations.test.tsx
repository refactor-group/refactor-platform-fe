import "../../../test-utils/backend-url";
import { fireEvent, render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionCancellations } from "@/components/ui/dashboard/session-cancellations";
import { Toaster } from "@/components/ui/sonner";
import { CancelReason } from "@/lib/api/coaching-session-errors";
import { toast } from "@/lib/toast";
import { server } from "@/test-utils/msw-server";
import type { CoachingSessionCancellation } from "@/types/coaching-session-cancellation";
import { None, Some } from "@/types/option";
import { FreshCache, refuse } from "../../../test-utils/move-requests";
import { BASE, requestableRelationship, said, settle, toasts } from "../../../test-utils/session-requests";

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

function mockBackend(cancellations: CoachingSessionCancellation[], seen = () => new HttpResponse(null, { status: 204 })) {
  server.use(
    http.get(`${BASE}/users/user-2/coaching_session_cancellations`, ({ request }) => {
      reads.push(new URL(request.url).search);
      return HttpResponse.json({ data: cancellations });
    }),
    http.post(`${BASE}/*`, ({ request }) => {
      posts.push(new URL(request.url).pathname);
      return seen();
    })
  );
}

const tree = (organizationId = Some("org-1"), shown = true) => (
  <>
    <Toaster theme="light" />
    <FreshCache>
      {shown && <SessionCancellations organizationId={organizationId} relationships={[requestableRelationship()]} />}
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

  it("says nothing when they can't be read, as from an older backend, and doesn't ask again", async () => {
    const read = vi.fn(refuse(404, "not_found"));
    server.use(http.get(`${BASE}/users/user-2/coaching_session_cancellations`, read));
    render(tree());
    await settle();
    expect(said()).toEqual([]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("reads nothing without an organization", async () => {
    mockBackend([canceled()]);
    render(tree(None));
    await settle();
    expect(reads).toEqual([]);
  });
});
