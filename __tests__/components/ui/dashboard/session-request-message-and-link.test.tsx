import "../../../test-utils/dashboard-mocks";
import { useEffect, useSyncExternalStore } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { DateTime } from "ts-luxon";
import { DashboardContainer } from "@/components/ui/dashboard/dashboard-container";
import { NewSessionDialogHost } from "@/components/ui/new-session/new-session-dialog-host";
import { Toaster } from "@/components/ui/sonner";
import { NewSessionDialogStoreProvider } from "@/lib/providers/new-session-dialog-store-provider";
import { OrganizationStateStoreProvider, useOrganizationStateStore } from "@/lib/providers/organization-state-store-provider";
import { WeekGridStoreProvider } from "@/lib/providers/week-grid-store-provider";
import { toast } from "@/lib/toast";
import { server } from "@/test-utils/msw-server";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { type CoachingSessionRequest, CoachingSessionRequestStatus } from "@/types/coaching-session-request";
import { None, Some } from "@/types/option";
import {
  COACH_VIEWER,
  COACHEE_VIEWER,
  createMockCoachingSessionRequest as request,
  createMockRelationship,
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
  toasts,
} from "../../../test-utils/session-requests";

// The dashboard as user-1, who starts in org-1, with the real organization store and a mocked backend.

const h = vi.hoisted(() => {
  let search = "";
  const listeners = new Set<() => void>();
  return {
    zone: "America/Chicago",
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    search: () => search,
    go: (url: string) => {
      search = url.split("?")[1] ?? "";
      listeners.forEach((listener) => listener());
    },
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: h.go }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(h.subscribe, h.search)),
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: "user-1", canScheduleSessions: true, userSession: { id: "user-1", roles: [] } }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => h.zone, useProfileTimezone: () => h.zone }));
vi.mock("@/lib/hooks/use-media-query", () => ({ useMediaQuery: () => Some(true) }));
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

const coached = (id: string, userId: string, first_name: string, organization_id = "org-1") =>
  createMockRelationship(
    {
      id,
      coachee_id: userId,
      organization_id,
      viewer: COACH_VIEWER,
      reschedule_notice_hours: Some(24),
      default_coaching_session_duration_minutes: Some(60),
    },
    { coach: NAMES.coach, coachee: { first_name, last_name: "Bourg" } }
  );
const CALEB = coached("rel-1", "user-2", "Caleb");
const PRIYA = coached("rel-2", "user-4", "Priya");
const DEV = coached("rel-9", "user-9", "Dev", "org-2");
/** Who coaches the viewer. */
const ANN = requestableRelationship(
  { id: "rel-3", coach_id: "user-3", coachee_id: "user-1" },
  { coach: ANN_BELL, coachee: NAMES.coach }
);
const asked = (day: number) => ({ created_at: DateTime.fromISO(`2026-01-0${day}T15:00:00Z`) });
const FROM_CALEB = request(asked(5));
const FROM_PRIYA = request({
  id: "sr-2",
  coaching_relationship_id: "rel-2",
  requester_id: "user-4",
  requested_start: "2026-01-09T16:00:00",
  ...asked(3),
});
const FROM_DEV = request({ id: "sr-9", coaching_relationship_id: "rel-9", organization_id: "org-2", requester_id: "user-9" });
const OWN = request({ id: "sr-own", coaching_relationship_id: "rel-3", requester_id: "user-1" });

type Answer = () => Response | Promise<Response>;
const ok = () => HttpResponse.json({ data: {} });

let relationships: CoachingRelationshipWithUserNames[];
let requests: CoachingSessionRequest[];
/** Each read of the requests, by organization. */
let reads: string[];
let answers: { path: string; body: unknown }[];
/** Replaces an answer: "relationships org-1", "requests org-1" or "requests all". "decline" only delays one. */
let overrides: Record<string, Answer>;
let organization: { id: string; select: (id: string) => void; remembered: Record<string, string> };

const relationshipsIn = (id: string) =>
  HttpResponse.json({ data: relationships.filter((r) => r.organization_id === id).map(relationshipWire) });
const requestsIn = (id: string) =>
  HttpResponse.json({ data: requests.filter((r) => id === "all" || r.organization_id === id).map(requestWire) });

function mockBackend() {
  server.use(
    http.get(`${BASE}/organizations/:id/coaching_relationships`, ({ params }) => {
      const id = String(params.id);
      return overrides[`relationships ${id}`]?.() ?? relationshipsIn(id);
    }),
    http.get(`${BASE}/users/user-1/coaching_session_requests`, ({ request: sent }) => {
      const id = new URL(sent.url).searchParams.get("organization_id") ?? "all";
      reads.push(id);
      return overrides[`requests ${id}`]?.() ?? requestsIn(id);
    }),
    http.get(`${BASE}/*`, () => HttpResponse.json({ data: [] })),
    http.post(`${BASE}/coaching_session_requests/:id/:answer`, async ({ params, request: sent }) => {
      answers.push({ path: `${params.id}/${params.answer}`, body: await sent.json() });
      await overrides[String(params.answer)]?.();
      requests = requests.filter((r) => r.id !== params.id);
      return HttpResponse.json({ data: {} });
    })
  );
}

function Outside() {
  const store = useOrganizationStateStore((s) => s);
  useEffect(() => {
    organization = {
      id: store.currentOrganizationId,
      select: store.setCurrentOrganizationId,
      remembered: store.lastOrganizationIdByUser,
    };
  }, [store]);
  return null;
}

const follow = async (id: string) => {
  act(() => h.go(`/dashboard?session_request=${id}`));
  await settle();
};
const selectOrganization = async (id: string) => {
  act(() => organization.select(id));
  await settle();
};

async function visit(url = "/dashboard") {
  h.go(url);
  mockBackend();
  render(
    <>
      <Toaster theme="light" />
      <FreshCache>
        <OrganizationStateStoreProvider>
          <NewSessionDialogStoreProvider>
            <WeekGridStoreProvider>
              <LiveUpdates />
              <Outside />
              <NewSessionDialogHost />
              <DashboardContainer />
            </WeekGridStoreProvider>
          </NewSessionDialogStoreProvider>
        </OrganizationStateStoreProvider>
      </FreshCache>
    </>
  );
  await settle();
  await settle();
  return userEvent.setup();
}
const visitLink = (id: string) => visit(`/dashboard?tab=1&session_request=${id}`);

const messageReview = () => within(toasts()[0]).getByRole("button", { name: "Review" });
/** Also while a dialog hides them. */
const card = (name: string) =>
  screen.queryByRole("button", { name: new RegExp(`${name} Bourg, session request, review$`), hidden: true });
const review = (name: string) => screen.queryByRole("dialog", { name: `${name} asked for a session` });
const anyDialog = () => screen.queryByRole("dialog");
const heading = () => screen.getByRole("heading", { name: "This week" });

const CALEB_ASKED = "Caleb asked for a session on Thu, Jan 8 at 3:00 PM.";
const GONE = "This request is no longer open.";
const FAILED = "Couldn't open the request · Try again";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW.toJSDate());
  vi.spyOn(console, "error").mockImplementation(() => {});
  toast.dismiss();
  sessionStorage.clear();
  localStorage.setItem(
    "organization-state-store",
    JSON.stringify({ state: { currentOrganizationId: "org-1", lastOrganizationIdByUser: { "user-1": "org-1" } }, version: 2 })
  );
  h.zone = "America/Chicago";
  relationships = [CALEB, PRIYA, DEV];
  requests = [FROM_CALEB];
  reads = [];
  answers = [];
  overrides = {};
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("the message", () => {
  it("says who asked and for when, in the viewer's zone", async () => {
    h.zone = "Pacific/Auckland";
    await visit();
    expect(said()).toEqual(["Caleb asked for a session on Fri, Jan 9 at 10:00 AM."]);
  });

  it("counts several, and Review opens the oldest", async () => {
    requests = [FROM_CALEB, FROM_PRIYA, request({ id: "sr-3", ...asked(4) })];
    const user = await visit();
    expect(said()).toEqual(["3 session requests are waiting."]);
    await user.click(messageReview());
    expect(review("Priya")).toBeInTheDocument();
  });

  it("closes for good when Review opens from it, and leaves the card", async () => {
    const user = await visit();
    await user.click(messageReview());
    expect(review("Caleb")).toBeInTheDocument();
    await settle();
    expect(said()).toEqual([]);
    await user.keyboard("{Escape}");
    await liveUpdate();
    expect(said()).toEqual([]);
    expect(card("Caleb")).toBeInTheDocument();
  });

  it("closes for good when Review opens from the card", async () => {
    const user = await visit();
    await user.click(card("Caleb")!);
    await settle();
    expect(said()).toEqual([]);
    await user.keyboard("{Escape}");
    await liveUpdate();
    expect(said()).toEqual([]);
  });

  it("stays closed through a refetch, whatever its order, and returns for a new request", async () => {
    requests = [FROM_CALEB, FROM_PRIYA];
    const user = await visit();
    await user.keyboard("{Escape}");
    requests = [FROM_PRIYA, FROM_CALEB];
    await liveUpdate();
    expect(said()).toEqual([]);
    expect(card("Caleb")).toBeInTheDocument();
    requests = [FROM_PRIYA, { ...FROM_CALEB, id: "sr-replacement" }];
    await liveUpdate();
    expect(said()).toEqual(["2 session requests are waiting."]);
  });

  it("waits for Review to close before telling of a new request", async () => {
    const user = await visit();
    await user.click(card("Caleb")!);
    requests = [FROM_CALEB, FROM_PRIYA];
    await liveUpdate();
    expect(said()).toEqual([]);
    await user.keyboard("{Escape}");
    await settle();
    expect(said()).toEqual(["2 session requests are waiting."]);
  });

  it("goes once nothing waits any more", async () => {
    await visit();
    expect(said()).toEqual([CALEB_ASKED]);
    requests = [{ ...FROM_CALEB, status: CoachingSessionRequestStatus.Accepted }];
    await liveUpdate();
    expect(said()).toEqual([]);
  });

  it("counts only what someone who's also coached has to answer, beside their own answers", async () => {
    relationships = [CALEB, ANN];
    requests = [OWN, { ...OWN, id: "sr-answered", status: CoachingSessionRequestStatus.Declined }, FROM_CALEB];
    await visit();
    expect(said().sort()).toEqual(["Ann declined your request for a session on Thu, Jan 8 at 3:00 PM.", CALEB_ASKED]);
  });
});

describe("the email link", () => {
  it("opens Review in the current organization, without the message behind it", async () => {
    requests = [FROM_CALEB, FROM_PRIYA];
    const user = await visitLink("sr-1");
    expect(review("Caleb")).toBeInTheDocument();
    expect(h.search()).toBe("tab=1");
    expect(said()).toEqual([]);
    await user.keyboard("{Escape}");
    await settle();
    expect(said()).toEqual([]);
  });

  it("selects the request's organization first, without remembering it, and leaves a later switch alone", async () => {
    requests = [FROM_CALEB, FROM_DEV];
    const user = await visitLink("sr-9");
    expect(review("Dev")).toBeInTheDocument();
    expect(organization).toMatchObject({ id: "org-2", remembered: { "user-1": "org-1" } });
    expect(h.search()).toBe("tab=1");
    await user.keyboard("{Escape}");
    await selectOrganization("org-1");
    await liveUpdate();
    expect(organization.id).toBe("org-1");
    expect(anyDialog()).not.toBeInTheDocument();
  });

  it("says nothing while it's still looking", async () => {
    const { landing, land } = held();
    requests = [FROM_CALEB, FROM_DEV];
    overrides["requests all"] = () => landing.then(() => requestsIn("all"));
    await visitLink("sr-9");
    expect(card("Caleb")).toBeInTheDocument();
    expect(said()).toEqual([]);
    expect(h.search()).toBe("tab=1");
    land();
    await waitFor(() => expect(review("Dev")).toBeInTheDocument());
    expect(said()).toEqual([]);
  });

  it("gives way to a switch made while the organization loads", async () => {
    requests = [FROM_DEV];
    overrides["relationships org-2"] = () => new Promise<Response>(() => {});
    await visitLink("sr-9");
    expect(organization.id).toBe("org-2");
    await selectOrganization("org-1");
    expect(organization.id).toBe("org-1");
    expect(anyDialog()).not.toBeInTheDocument();
    expect(said()).toEqual([]);
  });

  it.each<[string, CoachingSessionRequest[], string]>([
    ["isn't there", [], "sr-9"],
    ["is the viewer's own", [{ ...OWN, organization_id: "org-2" }], "sr-own"],
    ["was answered", [{ ...FROM_DEV, status: CoachingSessionRequestStatus.Accepted }], "sr-9"],
    ["has passed", [{ ...FROM_DEV, requested_start: "2026-01-06T14:00:00" }], "sr-9"],
  ])("says a request that %s is no longer open, and stays in this organization", async (_, there, id) => {
    requests = there;
    await visitLink(id);
    await liveUpdate();
    expect(said()).toEqual([GONE]);
    expect(organization.id).toBe("org-1");
    expect(h.search()).toBe("tab=1");
    expect(anyDialog()).not.toBeInTheDocument();
  });

  it("says a request the viewer can't answer is no longer open", async () => {
    relationships = [{ ...CALEB, viewer: COACHEE_VIEWER }];
    await visitLink("sr-1");
    expect(said()).toEqual([GONE]);
    expect(anyDialog()).not.toBeInTheDocument();
  });

  it.each(["requests all", "relationships org-2", "requests org-2"])("says it couldn't be opened when reading %s fails", async (read) => {
    requests = [FROM_DEV];
    overrides[read] = refuse(500, "boom");
    await visitLink("sr-9");
    await liveUpdate();
    expect(said()).toEqual([FAILED]);
    expect(h.search()).toBe("tab=1");
    expect(anyDialog()).not.toBeInTheDocument();
  });

  it("shows the waiting message once the link has failed", async () => {
    overrides["requests all"] = refuse(500, "boom");
    await visitLink("sr-1");
    expect(said().sort()).toEqual([CALEB_ASKED, FAILED]);
  });

  it("isn't looked for without the param", async () => {
    await visit("/dashboard?tab=1");
    expect(reads).toEqual(["org-1"]);
    expect(h.search()).toBe("tab=1");
  });

  it("works on an open dashboard, for a request that's newer than its list, and again for another", async () => {
    const user = await visit();
    requests = [FROM_CALEB, FROM_PRIYA];
    await follow("sr-2");
    await waitFor(() => expect(review("Priya")).toBeInTheDocument());
    await user.keyboard("{Escape}");
    await follow("sr-1");
    await waitFor(() => expect(review("Caleb")).toBeInTheDocument());
    await user.keyboard("{Escape}");
    await follow("sr-1");
    await waitFor(() => expect(review("Caleb")).toBeInTheDocument());
    expect(h.search()).toBe("");
    expect(said()).toEqual([]);
  });

  it("says it couldn't be opened when catching up with a newer request fails", async () => {
    requests = [];
    await visit();
    requests = [FROM_CALEB];
    overrides["requests org-1"] = refuse(500, "boom");
    await follow("sr-1");
    await waitFor(() => expect(said()).toEqual([FAILED]));
  });
});

describe("a link followed while a request is being answered", () => {
  const messageField = () => screen.getByLabelText(/^Message to/);
  const press = (name: string) => screen.getByRole("button", { name });
  const newSession = () => screen.queryByRole("dialog", { name: "New session" });

  /** Caleb's Review, about to be declined with a message. */
  async function decliningCaleb() {
    requests = [FROM_CALEB, FROM_PRIYA, FROM_DEV];
    const user = await visit();
    await user.click(card("Caleb")!);
    await user.click(press("Decline…"));
    await user.type(messageField(), "Away then");
    return user;
  }
  const expectUntouched = () => {
    expect(review("Caleb")).toBeInTheDocument();
    expect(messageField()).toHaveValue("Away then");
    expect(organization.id).toBe("org-1");
    expect(said()).toEqual([]);
  };
  const expectFresh = async (name: string) => {
    await waitFor(() => expect(review(name)).toBeInTheDocument());
    expect(screen.queryByLabelText(/^Message to/)).not.toBeInTheDocument();
  };

  it.each([
    ["the same organization", "sr-2", "Priya", "org-1"],
    ["another organization", "sr-9", "Dev", "org-2"],
  ])("waits for Review to close, then opens one in %s without what was typed", async (_, id, name, organizationId) => {
    const user = await decliningCaleb();
    await follow(id);
    await liveUpdate();
    expectUntouched();
    await user.click(press("Decline request"));
    await expectFresh(name);
    expect(answers).toEqual([{ path: "sr-1/decline", body: { note: "Away then" } }]);
    expect(organization.id).toBe(organizationId);
    expect(said()).toEqual(["Request declined"]);
    await user.click(press("Decline…"));
    expect(messageField()).toHaveValue("");
  });

  it("carries on when Review is closed unanswered", async () => {
    const user = await decliningCaleb();
    await follow("sr-9");
    await user.keyboard("{Escape}");
    await expectFresh("Dev");
    expect(answers).toEqual([]);
  });

  it("says a request is gone only once Review has closed", async () => {
    const user = await decliningCaleb();
    await follow("sr-nowhere");
    await settle();
    expectUntouched();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(said()).toContain(GONE));
    expect(anyDialog()).not.toBeInTheDocument();
  });

  it("gives way to a Review opened while it was still looking", async () => {
    const { landing, land } = held();
    requests = [FROM_CALEB, FROM_DEV];
    overrides["requests all"] = () => landing.then(() => requestsIn("all"));
    const user = await visitLink("sr-9");
    await user.click(card("Caleb")!);
    land();
    await settle();
    expect(review("Caleb")).toBeInTheDocument();
    expect(organization.id).toBe("org-1");
    await user.keyboard("{Escape}");
    await expectFresh("Dev");
  });

  it("waits while the answer is being sent, until its refetch lands", async () => {
    const answer = held();
    const refetch = held();
    overrides.decline = () => answer.landing.then(ok);
    const user = await decliningCaleb();
    await user.click(press("Decline request"));
    await follow("sr-9");
    expectUntouched();
    overrides["requests org-1"] = () => refetch.landing.then(() => requestsIn("org-1"));
    answer.land();
    await waitFor(() => expect(review("Caleb")).not.toBeInTheDocument());
    await settle();
    expect(organization.id).toBe("org-1");
    expect(anyDialog()).not.toBeInTheDocument();
    refetch.land();
    await expectFresh("Dev");
  });

  it("waits for New session, opened for a request", async () => {
    requests = [FROM_CALEB, FROM_PRIYA];
    const user = await visit();
    await user.click(card("Caleb")!);
    await follow("sr-2");
    await user.click(press("Choose another time…"));
    await waitFor(() => expect(newSession()).toBeInTheDocument());
    await settle();
    expect(review("Priya")).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await expectFresh("Priya");
    expect(newSession()).not.toBeInTheDocument();
  });

  it("waits for any other open dialog, without switching organizations under it", async () => {
    const { landing, land } = held();
    requests = [FROM_DEV];
    overrides["requests all"] = () => landing.then(() => requestsIn("all"));
    const user = await visitLink("sr-9");
    await user.click(press("Schedule session"));
    await waitFor(() => expect(newSession()).toBeInTheDocument());
    land();
    await settle();
    await settle();
    expect(newSession()).toBeInTheDocument();
    expect(organization.id).toBe("org-1");
    expect(review("Dev")).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await expectFresh("Dev");
    expect(organization.id).toBe("org-2");
  });

  it("is dropped when it's to the request in Review", async () => {
    const user = await decliningCaleb();
    act(() => h.go("/dashboard?tab=1&session_request=sr-1"));
    await settle();
    expectUntouched();
    expect(h.search()).toBe("tab=1");
    await user.keyboard("{Escape}");
    await settle();
    expect(anyDialog()).not.toBeInTheDocument();
    expect(said()).toEqual([]);
    // Following it once more opens it.
    await follow("sr-1");
    await expectFresh("Caleb");
  });

  it.each([
    ["before it's sent", false],
    ["while the answer is being sent", true],
  ])("says nothing more after declining the request it's to, followed %s", async (_, sending) => {
    const { landing, land } = held();
    overrides.decline = () => landing.then(ok);
    const user = await decliningCaleb();
    requests = [FROM_CALEB];
    await liveUpdate();
    if (!sending) await follow("sr-1");
    await user.click(press("Decline request"));
    if (sending) await follow("sr-1");
    land();
    await waitFor(() => expect(anyDialog()).not.toBeInTheDocument());
    await settle();
    await settle();
    expect(said()).toEqual(["Request declined"]);
  });

  it("is dropped when it's to the request New session is open for", async () => {
    const user = await visit();
    await user.click(card("Caleb")!);
    await user.click(press("Choose another time…"));
    await waitFor(() => expect(newSession()).toBeInTheDocument());
    await follow("sr-1");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(newSession()).not.toBeInTheDocument());
    await settle();
    expect(anyDialog()).not.toBeInTheDocument();
    expect(said()).toEqual([]);
  });

  it("still opens Review after one that was asked to open for a request already gone", async () => {
    await visit();
    const stale = messageReview();
    requests = [];
    await liveUpdate();
    fireEvent.click(stale);
    await settle();
    expect(anyDialog()).not.toBeInTheDocument();
    expect(said()).toEqual([GONE]);
    requests = [FROM_PRIYA];
    await liveUpdate();
    const waiting = "Priya asked for a session on Fri, Jan 9 at 10:00 AM.";
    expect(said().sort()).toEqual([waiting, GONE]);
    await follow("sr-nowhere");
    await waitFor(() => expect(said().sort()).toEqual([waiting, GONE, GONE]));
    await follow("sr-2");
    await expectFresh("Priya");
  });

  it("never hands what was typed to another request, however its Review opens", async () => {
    await decliningCaleb();
    fireEvent.click(card("Priya")!);
    await expectFresh("Priya");
  });
});

describe("focus after Review", () => {
  const NEXT_WEEK = { ...FROM_CALEB, requested_start: "2026-01-15T21:00:00" };
  const fromMessage = async () => {
    const user = await visit();
    await user.click(messageReview());
    return user;
  };

  describe.each([
    ["the message", fromMessage],
    ["the link", () => visitLink("sr-1")],
  ])("opened from %s", (_, open) => {
    it("goes to the request's card when it's on screen", async () => {
      const user = await open();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(card("Caleb")).toHaveFocus());
    });

    it("goes to the week's heading when the card is in another week", async () => {
      requests = [NEXT_WEEK];
      const user = await open();
      expect(card("Caleb")).not.toBeInTheDocument();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(heading()).toHaveFocus());
    });

    it("goes to the week's heading once accepting takes the card away", async () => {
      const user = await open();
      await user.click(screen.getByRole("button", { name: "Schedule Thu 3:00 PM" }));
      await waitFor(() => expect(card("Caleb")).not.toBeInTheDocument());
      await waitFor(() => expect(heading()).toHaveFocus());
    });
  });
});
