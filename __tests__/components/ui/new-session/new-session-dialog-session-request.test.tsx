import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { DateTime } from "ts-luxon";
import { NewSessionDialog } from "@/components/ui/new-session/new-session-dialog";
import type { NewSessionRequest } from "@/lib/stores/new-session-dialog-store";
import { toast } from "@/lib/toast";
import { server } from "@/test-utils/msw-server";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import { None, Some } from "@/types/option";
import { createMockCoachingSessionRequest, createMockRelationship } from "../../../test-utils";
import { FreshCache, pickDay, pickTime, refuse } from "../../../test-utils/move-requests";
import { relationshipWire } from "../../../test-utils/session-requests";

// The dialog as user-1, whose current organization is org-1, against a mocked backend.

const BASE = "http://localhost:4000";
// Tuesday, 9:00 AM in Chicago.
const NOW = "2026-01-06T15:00:00Z";
const CHICAGO = "America/Chicago";
const h = vi.hoisted(() => ({ zone: "" }));

vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ userId: "user-1", canScheduleSessions: true, userSession: { id: "user-1", roles: [] } }),
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => h.zone, useProfileTimezone: () => h.zone }));
vi.mock("@/lib/hooks/use-working-hours", () => ({ useWorkingHours: () => ({ start: 9 * 60, end: 17 * 60 }) }));
vi.mock("@/lib/hooks/use-media-query", () => ({ useMediaQuery: () => Some(true) }));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const CALEB = createMockRelationship();
/** Two with Caleb in another organization; the request is in the second. */
const ELSEWHERE = [
  createMockRelationship({ id: "rel-8", organization_id: "org-2" }),
  createMockRelationship({ id: "rel-9", organization_id: "org-2" }),
];
const PRIYA = createMockRelationship(
  { id: "rel-3", coachee_id: "user-4" },
  { coachee: { first_name: "Priya", last_name: "Raman" } }
);

const sessionWire = (id: string, date: string, relationship: CoachingRelationshipWithUserNames) => ({
  id,
  coaching_relationship_id: relationship.id,
  date,
  duration_minutes: 60,
  title: null,
  created_at: NOW,
  updated_at: NOW,
  relationship: relationshipWire(relationship),
  participants: relationship.participants,
});
/** Fridays at 9:20 AM in Auckland, Thursdays at 2:20 PM in Chicago. */
const USUAL = ["2025-12-18T20:20:00", "2026-01-01T20:20:00"].map((date, i) => sessionWire(`past-${i}`, date, CALEB));
const PRIYA_THURSDAY = sessionWire("s-priya", "2026-01-08T22:00:00", PRIYA);

let relationships: Record<string, CoachingRelationshipWithUserNames[]>;
let sessions: ReturnType<typeof sessionWire>[];
let writes: { call: string; body: unknown }[];
let reads: string[];
let answer: () => Response;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(DateTime.fromISO(NOW).toJSDate());
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.zone = CHICAGO;
  relationships = { "org-1": [CALEB, PRIYA], "org-2": ELSEWHERE };
  sessions = USUAL;
  writes = [];
  reads = [];
  answer = () => HttpResponse.json({ data: {} });
  const write = async ({ request }: { request: Request }) => {
    writes.push({ call: `${request.method} ${new URL(request.url).pathname}`, body: await request.json() });
    return answer();
  };
  server.use(
    http.get(`${BASE}/organizations/:id/coaching_relationships`, ({ params }) =>
      HttpResponse.json({ data: relationships[String(params.id)].map(relationshipWire) })
    ),
    http.get(`${BASE}/users/user-1/coaching_sessions`, () => {
      reads.push("sessions");
      return HttpResponse.json({ data: sessions });
    }),
    http.get(`${BASE}/users/:id/busy_times`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      return HttpResponse.json({ data: { from: query.get("from"), to: query.get("to"), busy: [] } });
    }),
    http.get(`${BASE}/*`, () => HttpResponse.json({ data: [] })),
    http.post(`${BASE}/coaching_sessions`, write),
    http.post(`${BASE}/coaching_session_series`, write),
    http.put(`${BASE}/coaching_sessions/:id`, write)
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function open(request: NewSessionRequest) {
  const onClose = vi.fn();
  render(
    <FreshCache>
      <NewSessionDialog request={request} onClose={onClose} />
    </FreshCache>
  );
  await waitFor(() => expect(reads.length).toBeGreaterThan(1));
  return onClose;
}

const openAsked = (overrides?: Partial<CoachingSessionRequest>) =>
  open({
    kind: "answer",
    asked: createMockCoachingSessionRequest({ note: Some("Private words"), ...overrides }),
    requester: CALEB.participants[1],
    returnFocus: vi.fn(),
  });

const next = () => fireEvent.click(screen.getByRole("button", { name: "Next step" }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const rail = () => within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
const scheduleOne = async () => fireEvent.click(await screen.findByRole("button", { name: "Schedule session" }));
const weekly = async () => {
  fireEvent.click(button("Weekly"));
  fireEvent.click(await screen.findByRole("button", { name: "Schedule 8 sessions" }));
};
const logged = () => vi.mocked(console.error).mock.calls.flat();

const oneOff = (relationshipId = "rel-1") => ({
  id: "",
  coaching_relationship_id: relationshipId,
  date: "2026-01-08T17:00:00",
  duration_minutes: 60,
  title: null,
  ical_recurrence_id: null,
  created_at: expect.any(String),
  updated_at: expect.any(String),
});
const series = {
  coaching_relationship_id: "rel-1",
  start_at: "2026-01-08T17:00:00",
  duration_minutes: 60,
  recurrence: { frequency: "weekly", by_weekdays: ["Thu"], count: 8 },
};

/** What creating a series answers. */
const seriesWire = {
  series: {
    id: "series-1",
    rule: { start_at: series.start_at, timezone: CHICAGO, recurrence: { frequency: "weekly", interval: 1 } },
    created_at: NOW,
    updated_at: NOW,
  },
  sessions: [],
};

describe("New session opened for a request", () => {
  it("has the person fixed and everything but the time filled in, in the viewer's zone", async () => {
    h.zone = "Pacific/Auckland";
    await openAsked({ requested_start: "2026-02-12T21:00:00", duration_minutes: 45 });
    expect(screen.getByRole("dialog", { name: "New session" })).toBeInTheDocument();
    expect(screen.getByText("Caleb Bourg")).toBeInTheDocument();
    expect(screen.getByText("Requested Fri, Feb 13, 10:00 AM")).toBeInTheDocument();
    expect(rail().map((row) => row.textContent)).toEqual(["WhenSet a date and time", expect.stringMatching(/^Repeats/)]);
    expect(screen.getByText("1 of 2")).toBeInTheDocument();
    expect(button(/^Friday, February 13(,|$)/)).toHaveAttribute("aria-pressed", "true");
    expect(button("45 min")).toHaveAttribute("aria-pressed", "true");
    // The usual time is known, and only suggested.
    expect(await screen.findByRole("button", { name: "9:20 AM" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText("Start time")).toHaveValue("");
    expect(button("Previous step")).toBeDisabled();
  });

  it("goes to the request's own relationship, in an organization that isn't the current one", async () => {
    const onClose = await openAsked({ coaching_relationship_id: "rel-9", organization_id: "org-2" });
    pickTime("11:00");
    next();
    await scheduleOne();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(writes).toEqual([
      { call: "POST /coaching_sessions", body: { ...oneOff("rel-9"), coaching_session_request_id: "sr-1" } },
    ]);
  });
});

describe("the last step's hint without a time", () => {
  const ASKS_WHEN = "Choose a date and time to schedule.";
  const ASKS_ALL = "Choose a person, date and time to schedule.";

  it("doesn't ask for a person when it's opened for a request", async () => {
    await openAsked();
    next();
    expect(screen.getByText(ASKS_WHEN)).toBeInTheDocument();
    expect(screen.queryByText(ASKS_ALL)).not.toBeInTheDocument();
  });

  it("still does when scheduling normally", async () => {
    await open({ kind: "schedule", date: None, person: None, ask: None });
    next();
    next();
    expect(screen.getByText(ASKS_ALL)).toBeInTheDocument();
    expect(screen.queryByText(ASKS_WHEN)).not.toBeInTheDocument();
  });
});

describe("what is sent", () => {
  const SCHEDULED = "Scheduled · Caleb Bourg · Thursday, January 8 · 11:00 AM · 60 min";

  it.each([
    ["session", scheduleOne, "POST /coaching_sessions", oneOff(), SCHEDULED],
    ["series", weekly, "POST /coaching_session_series", series, `${SCHEDULED} · Weekly, for 8 sessions`],
  ])("names the request with a %s", async (_, schedule, call, body, message) => {
    answer = () => HttpResponse.json({ data: seriesWire });
    const onClose = await openAsked();
    pickTime("11:00");
    next();
    await schedule();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(writes).toEqual([{ call, body: { ...body, coaching_session_request_id: "sr-1" } }]);
    expect(vi.mocked(toast.success).mock.calls).toEqual([[message]]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each([
    ["session", scheduleOne, oneOff()],
    ["series", weekly, series],
  ])("has no such key for a %s scheduled normally", async (_, schedule, body) => {
    answer = () => HttpResponse.json({ data: seriesWire });
    const onClose = await open({ kind: "schedule", date: None, person: Some("user-2"), ask: None });
    await waitFor(() => expect(rail()[0]).toHaveTextContent("Caleb Bourg"));
    next();
    pickDay("Thursday, January 8");
    pickTime("11:00");
    fireEvent.click(button("60 min"));
    next();
    await schedule();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(writes.map((w) => w.body)).toEqual([body]);
    expect(writes[0].body).not.toHaveProperty("coaching_session_request_id");
  });
});

describe("an overlap settled by moving the other session", () => {
  async function toConfirm() {
    sessions = [...USUAL, PRIYA_THURSDAY];
    const onClose = await openAsked();
    pickTime("16:00");
    await waitFor(() => expect(rail()).toHaveLength(3));
    next();
    next();
    fireEvent.click(await screen.findByRole("button", { name: "9:00 AM" }));
    await scheduleOne();
    return onClose;
  }

  it("schedules first, naming the request, then moves the other", async () => {
    const onClose = await toConfirm();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(writes).toEqual([
      { call: "POST /coaching_sessions", body: { ...oneOff(), date: "2026-01-08T22:00:00", coaching_session_request_id: "sr-1" } },
      { call: "PUT /coaching_sessions/s-priya", body: { date: "2026-01-08T15:00:00", duration_minutes: 60 } },
    ]);
  });

  it("moves nothing when it's refused", async () => {
    answer = refuse(409, "session_request_not_pending");
    const onClose = await toConfirm();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(writes.map((w) => w.call)).toEqual(["POST /coaching_sessions"]);
  });
});

describe("a refusal", () => {
  it.each([
    [409, "session_request_not_pending"],
    [422, "invalid_session_request"],
  ])("closes and refetches for a %i %s, saying why once", async (status, reason) => {
    answer = refuse(status, reason);
    const onClose = await openAsked();
    pickTime("11:00");
    next();
    await screen.findByRole("button", { name: "Schedule session" });
    const before = reads.length;
    await scheduleOne();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
    expect(vi.mocked(toast.error).mock.calls).toEqual([["This request is no longer open."]]);
    expect(toast.success).not.toHaveBeenCalled();
    expect(writes).toHaveLength(1);
    expect(logged()).toEqual(["Failed to schedule coaching session:", reason]);
  });

  it("stays open with what was picked after a server error, and logs no payload", async () => {
    answer = refuse(500, "boom");
    const onClose = await openAsked();
    pickTime("11:00");
    next();
    await scheduleOne();
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button("Schedule session")).toBeEnabled());
    expect(onClose).not.toHaveBeenCalled();
    expect(rail()[0]).toHaveTextContent("Thursday, January 8, 11:00 AM");
    expect(logged().every((part) => typeof part === "string")).toBe(true);
    expect(logged().join(" ")).not.toMatch(/sr-1|Private words/);
  });
});
