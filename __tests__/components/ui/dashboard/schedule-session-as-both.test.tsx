import "../../../test-utils/dashboard-mocks";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { DashboardContainer } from "@/components/ui/dashboard/dashboard-container";
import { NewSessionDialogHost } from "@/components/ui/new-session/new-session-dialog-host";
import { NewSessionDialogStoreProvider } from "@/lib/providers/new-session-dialog-store-provider";
import { WeekGridStoreProvider } from "@/lib/providers/week-grid-store-provider";
import { server } from "@/test-utils/msw-server";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { None, Some } from "@/types/option";
import { COACH_VIEWER, createMockRelationship } from "../../../test-utils";
import { clickSend, FreshCache, NAMES, pickTime } from "../../../test-utils/move-requests";
import { ANN_BELL, BASE, held, NOW, relationshipWire, requestableRelationship, settle } from "../../../test-utils/session-requests";

// Schedule session as user-2, who is coached and also coaches, with both dialogs and their real store.

const ZONE = "America/Chicago";

vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: "user-2", canScheduleSessions: true, userSession: { id: "user-2", roles: [] } }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => ZONE, useProfileTimezone: () => ZONE }));
vi.mock("@/lib/hooks/use-media-query", () => ({ useMediaQuery: () => Some(true) }));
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

const JIM = requestableRelationship();
const ANN = requestableRelationship({ id: "rel-2", coach_id: "user-3" }, { coach: ANN_BELL, coachee: NAMES.coachee });
const PRIYA = createMockRelationship(
  { id: "rel-3", coach_id: "user-2", coachee_id: "user-4", viewer: COACH_VIEWER },
  { coachee: { first_name: "Priya", last_name: "Raman" } }
);
/** Jim, coached by the viewer in return. */
const JIM_COACHED = createMockRelationship(
  { id: "rel-4", coach_id: "user-2", coachee_id: "user-1", viewer: COACH_VIEWER },
  { coachee: NAMES.coach }
);

let relationships: CoachingRelationshipWithUserNames[];
let loading: Promise<unknown>;
let posts: { path: string; body: unknown }[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW.toJSDate());
  relationships = [JIM, PRIYA];
  posts = [];
  loading = Promise.resolve();
  server.use(
    http.get(`${BASE}/organizations/:id/coaching_relationships`, async () => {
      await loading;
      return HttpResponse.json({ data: relationships.map(relationshipWire) });
    }),
    http.get(`${BASE}/users/:id/busy_times`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      return HttpResponse.json({ data: { from: query.get("from"), to: query.get("to"), busy: [] } });
    }),
    http.get(`${BASE}/*`, () => HttpResponse.json({ data: [] })),
    http.post(`${BASE}/*`, async ({ request }) => {
      posts.push({ path: new URL(request.url).pathname, body: await request.json() });
      return HttpResponse.json({ data: {} });
    })
  );
});
afterEach(() => vi.useRealTimers());

const newSession = () => screen.queryByRole("dialog", { name: "New session" });
const request = () => screen.queryByRole("dialog", { name: "Schedule a session" });
const coaches = (name = "Your coach") => within(screen.getByRole("region", { name }));
const scheduled = async () => {
  await showEveryone();
  return within(screen.getByRole("region", { name: "People you schedule" }));
};
const dayButton = () => screen.findByRole("button", { name: "Schedule on Friday, January 9" });

async function open(opener: () => Promise<HTMLElement>, press?: (button: HTMLElement) => void) {
  const user = userEvent.setup();
  render(
    <FreshCache>
      <NewSessionDialogStoreProvider>
        <WeekGridStoreProvider>
          <DashboardContainer />
          <NewSessionDialogHost />
        </WeekGridStoreProvider>
      </NewSessionDialogStoreProvider>
    </FreshCache>
  );
  const button = await opener();
  if (press) press(button);
  else await user.click(button);
  await waitFor(() => expect(newSession()).toBeInTheDocument());
  return { user, button };
}
/** Nobody here has sessions, so they start hidden as inactive. */
const showEveryone = async () => fireEvent.click(await screen.findByRole("button", { name: /^Show everyone/ }));
const fromHeader = () => screen.findByRole("button", { name: "Schedule session" });

describe("Schedule session for someone who is coached and coaches", () => {
  it("is the one button, and lists the coach apart from the people to schedule", async () => {
    await open(fromHeader);
    await screen.findByRole("region", { name: "Your coach" });
    expect(coaches().getAllByRole("button").map((b) => b.textContent)).toEqual([expect.stringContaining("Jim Hodapp")]);
    const people = await scheduled();
    expect(people.getByRole("button", { name: /Priya Raman/ })).toBeInTheDocument();
    expect(people.queryByRole("button", { name: /Jim Hodapp/ })).not.toBeInTheDocument();
  });

  it("schedules someone they coach, as before", async () => {
    const { user } = await open(fromHeader);
    await user.click((await scheduled()).getByRole("button", { name: /Priya Raman/ }));
    expect(newSession()).toBeInTheDocument();
    expect(request()).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Priya Raman/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("asks the coach picked, on the day it was opened from, then returns focus there", async () => {
    relationships = [JIM, ANN, PRIYA];
    const { user, button } = await open(dayButton);
    await user.click(coaches("Your coaches").getByRole("button", { name: /Jim Hodapp/ }));
    expect(newSession()).not.toBeInTheDocument();
    expect(request()).toBeInTheDocument();
    expect(screen.getByText("60 minutes with Jim Hodapp")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Coach" })).not.toBeInTheDocument();
    expect(within(request()!).getByRole("button", { name: /^Friday, January 9/ })).toHaveAttribute("aria-pressed", "true");
    pickTime("10:00");
    clickSend();
    await waitFor(() => expect(request()).not.toBeInTheDocument());
    expect(posts).toEqual([
      {
        path: "/coaching_session_requests",
        body: { coaching_relationship_id: "rel-1", requested_start: "2026-01-09T16:00:00" },
      },
    ]);
    await waitFor(() => expect(button).toHaveFocus());
  });

  it("goes back to choose someone else, and still returns focus on close", async () => {
    const { user, button } = await open(fromHeader);
    await user.click(coaches().getByRole("button", { name: /Jim Hodapp/ }));
    await user.click(screen.getByRole("button", { name: "Choose someone else" }));
    expect(request()).not.toBeInTheDocument();
    expect(newSession()).toBeInTheDocument();
    await user.click(coaches().getByRole("button", { name: /Jim Hodapp/ }));
    expect(request()).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(button).toHaveFocus());
    expect(newSession()).not.toBeInTheDocument();
  });

  it("lists someone in both places when each coaches the other", async () => {
    relationships = [JIM, JIM_COACHED];
    await open(fromHeader);
    expect(coaches().getByRole("button", { name: /Jim Hodapp/ })).toBeInTheDocument();
    expect((await scheduled()).getByRole("button", { name: /Jim Hodapp/ })).toBeInTheDocument();
  });

  it("lists the coach once loaded, when opened before that", async () => {
    const { landing, land } = held();
    loading = landing;
    const { user } = await open(fromHeader);
    expect(screen.queryByRole("region", { name: "Your coach" })).not.toBeInTheDocument();
    land();
    await screen.findByRole("region", { name: "Your coach" });
    await user.click(coaches().getByRole("button", { name: /Jim Hodapp/ }));
    expect(request()).toBeInTheDocument();
  });

  it("leaves focus alone when the button never had it, as in Safari", async () => {
    const { user, button } = await open(fromHeader, (b) => fireEvent.click(b));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(newSession()).not.toBeInTheDocument());
    await settle();
    expect(button).not.toHaveFocus();
  });

  it("shows no coaches to someone who only schedules", async () => {
    relationships = [PRIYA];
    await open(fromHeader);
    await showEveryone();
    expect(screen.getByRole("button", { name: /Priya Raman/ })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /Your coach|People you schedule/ })).not.toBeInTheDocument();
  });
});
