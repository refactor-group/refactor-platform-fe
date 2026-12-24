import "../../../test-utils/backend-url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { Settings } from "ts-luxon";
import { useRouter } from "next/navigation";
import { NewSessionDialog } from "@/components/ui/new-session/new-session-dialog";
import { useCoachingRelationshipList } from "@/lib/api/coaching-relationships";
import {
  CoachingSessionApi,
  useEnrichedCoachingSessionsForUser,
  useNearestEachCoachingSessions,
} from "@/lib/api/coaching-sessions";
import { CoachingSessionSeriesApi } from "@/lib/api/coaching-session-series";
import { useOAuthConnections } from "@/lib/api/oauth-connection";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { useRefreshBusyTimes } from "@/lib/hooks/use-sse-cache-invalidation";
import type { NewSessionRequest } from "@/lib/stores/new-session-dialog-store";
import { toSessionDate } from "@/lib/session-window";
import { MoveScope } from "@/lib/scheduling";
import { server } from "@/test-utils/msw-server";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { None, Some } from "@/types/option";
import { createMockCoachingSessionRequest, createMockRelationship, createMockSession } from "../../../test-utils";
import { FreshCache } from "../../../test-utils/move-requests";
import { held, settle } from "../../../test-utils/session-requests";
import {
  ALL,
  E_18,
  NEAREST,
  NOW,
  P_18,
  RELATIONSHIPS,
  at,
  coachedBySomeoneElse,
} from "../../../lib/scheduling/roster";

vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ userId: "me", isACoach: true, canScheduleSessions: true, userSession: { id: "me", timezone: "America/Chicago" } }),
}));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/api/coaching-relationships", () => ({ useCoachingRelationshipList: vi.fn() }));
vi.mock("@/lib/api/oauth-connection", () => ({ useOAuthConnections: vi.fn() }));
vi.mock("@/lib/api/organizations", () => ({
  useOrganizationList: () => ({ organizations: [], isLoading: false, isError: undefined, refresh: vi.fn() }),
}));
vi.mock("@/lib/api/users", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/users")>()),
  useUser: () => ({
    user: { id: "me", default_coaching_session_duration_minutes: 50 },
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  }),
}));
vi.mock("@/lib/api/coaching-sessions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/coaching-sessions")>();
  return {
    ...actual,
    useNearestEachCoachingSessions: vi.fn(),
    useEnrichedCoachingSessionsForUser: vi.fn(),
    CoachingSessionApi: { ...actual.CoachingSessionApi, create: vi.fn(), update: vi.fn(), move: vi.fn() },
  };
});
vi.mock("@/lib/api/coaching-session-series", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/coaching-session-series")>();
  return { ...actual, CoachingSessionSeriesApi: { ...actual.CoachingSessionSeriesApi, create: vi.fn() } };
});
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const create = vi.mocked(CoachingSessionApi.create);
const move = vi.mocked(CoachingSessionApi.move);
const createSeries = vi.mocked(CoachingSessionSeriesApi.create);
const push = vi.fn();

function viewport(desktop: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: desktop, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  );
}

function serveRelationships(relationships: CoachingRelationshipWithUserNames[]) {
  vi.mocked(useCoachingRelationshipList).mockReturnValue({
    relationships,
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof useCoachingRelationshipList>);
}

const originalNow = Settings.now;

beforeEach(() => {
  vi.clearAllMocks();
  Settings.now = () => NOW.toMillis();
  viewport(true);
  vi.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<typeof useRouter>);
  serveRelationships(RELATIONSHIPS);
  vi.mocked(useNearestEachCoachingSessions).mockReturnValue({ sessions: NEAREST, isLoading: false, isError: undefined });
  vi.mocked(useEnrichedCoachingSessionsForUser).mockReturnValue({
    enrichedSessions: ALL,
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof useEnrichedCoachingSessionsForUser>);
  vi.mocked(useOAuthConnections).mockReturnValue({
    connections: [{ provider: "google" }],
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof useOAuthConnections>);
  create.mockResolvedValue(createMockSession({ id: "new" }));
  move.mockResolvedValue(createMockSession({ id: "e-18" }));
  createSeries.mockResolvedValue({ coaching_sessions: Array(8).fill(createMockSession()) } as unknown as Awaited<
    ReturnType<typeof CoachingSessionSeriesApi.create>
  >);
});

afterEach(() => {
  Settings.now = originalNow;
  vi.unstubAllGlobals();
});

function renderDialog(date = None as Parameters<typeof NewSessionDialog>[0]["request"]["date"]) {
  const onClose = vi.fn();
  render(<NewSessionDialog request={{ kind: "schedule", date, person: None, ask: None }} onClose={onClose} />);
  return onClose;
}

const next = () => fireEvent.click(screen.getByRole("button", { name: "Next step" }));
// Cards are named by their avatar initials, then the name and sub-line.
const person = (name: string) => screen.getByRole("button", { name: new RegExp(name) });
const day = (label: string) => screen.getByRole("button", { name: new RegExp(`^${label}(,|$)`) });
const typeTime = (value: string) => fireEvent.change(screen.getByLabelText("Start time"), { target: { value } });

function serveSessions(state: { isLoading?: boolean; isError?: unknown }) {
  vi.mocked(useEnrichedCoachingSessionsForUser).mockReturnValue({
    enrichedSessions: [],
    isLoading: state.isLoading ?? false,
    isError: state.isError,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof useEnrichedCoachingSessionsForUser>);
}

function toLastStep() {
  renderDialog();
  fireEvent.click(person("Priya Raman"));
  next();
  fireEvent.click(day("Thursday, August 20"));
  typeTime("10:00");
  next();
}

describe("NewSessionDialog: the calendar hasn't been read", () => {
  it("waits for your sessions to load before it can confirm", () => {
    serveSessions({ isLoading: true });
    toLastStep();
    expect(screen.getByText("Checking your calendar…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Schedule/ })).not.toBeInTheDocument();
  });

  it("says so when your sessions couldn't load, and doesn't confirm", () => {
    serveSessions({ isError: new Error("boom") });
    toLastStep();
    expect(screen.getByText("Couldn't check your calendar. Close and try again.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Schedule/ })).not.toBeInTheDocument();
  });
});

/** Where the backend stops covering, 90 days ahead. */
const HORIZON = "2026-11-15T16:00:00";
const button = (name: string) => screen.getByRole("button", { name });
const chip = (name: string) => screen.queryByRole("button", { name });
const startTime = () => screen.getByLabelText("Start time");
const line = () => screen.getByText((_, element) => element?.getAttribute("role") === "status");
const nextMonth = () => fireEvent.click(button("Next month"));

/** Busy times in Chicago by person, or by "person except session" for a read that leaves one out. */
let busyTimes: Record<string, [string, string][]>;
/** Every read, as "person month", with any session left out. */
let asked: string[];
let answer: (person: string) => Promise<unknown>;

function serveBusyTimes() {
  busyTimes = {};
  asked = [];
  answer = () => Promise.resolve();
  server.use(
    http.get("*/users/:id/busy_times", async ({ request, params }) => {
      const query = new URL(request.url).searchParams;
      const [from, to] = [query.get("from")!, query.get("to")!];
      const except = query.get("except_session_id");
      const person = String(params.id);
      asked.push([person, from.slice(0, 7), ...(except ? [`except ${except}`] : [])].join(" "));
      try {
        await answer(person);
      } catch {
        return new HttpResponse(null, { status: 500 });
      }
      const busy = (busyTimes[`${person} except ${except}`] ?? busyTimes[person] ?? [])
        .map(([start, end]) => ({ start: toSessionDate(at(start)), end: toSessionDate(at(end)) }))
        .filter((b) => b.end > from && b.start < to);
      return HttpResponse.json({ data: { from, to: to > HORIZON ? HORIZON : to, busy } });
    })
  );
}

function serveOwn(sessions: EnrichedCoachingSession[]) {
  vi.mocked(useEnrichedCoachingSessionsForUser).mockReturnValue({
    enrichedSessions: sessions,
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof useEnrichedCoachingSessionsForUser>);
}

const SCHEDULE: NewSessionRequest = { kind: "schedule", date: None, person: None, ask: None };
const reschedule = (session: EnrichedCoachingSession): NewSessionRequest => ({
  kind: "move",
  session: { ...session, coaching_session_series_id: None },
  scope: MoveScope.This,
  target: None,
});

let refreshBusyTimes: () => Promise<unknown>;
function BusyTimesRefresher() {
  const refresh = useRefreshBusyTimes();
  useEffect(() => {
    refreshBusyTimes = refresh;
  });
  return null;
}

async function refetch() {
  await act(() => refreshBusyTimes());
  await settle();
}

function open(request: NewSessionRequest = SCHEDULE) {
  render(
    <FreshCache>
      <BusyTimesRefresher />
      <NewSessionDialog request={request} onClose={vi.fn()} />
    </FreshCache>
  );
}

/** On When with `name` chosen and Tuesday, August 18 picked. */
function toTuesday(name: string) {
  open();
  fireEvent.click(person(name));
  next();
  fireEvent.click(day("Tuesday, August 18"));
}

describe("NewSessionDialog: the other person's calendar", () => {
  beforeEach(serveBusyTimes);

  it("reads only the chosen person's, from when they're chosen, a month at a time", async () => {
    open();
    await settle();
    expect(asked).toEqual([]);
    fireEvent.click(person("Priya Raman"));
    await waitFor(() => expect(asked).toEqual(["priya 2026-08"]));
    next();
    nextMonth();
    await waitFor(() => expect(asked).toEqual(["priya 2026-08", "priya 2026-09"]));
    fireEvent.click(day("Wednesday, September 9"));
    typeTime("10:00");
    await settle();
    expect(asked).toHaveLength(2);
  });

  it("suggests only times free for both, and marks nobody else's times on the calendar", async () => {
    busyTimes.sara = [["2026-08-18T10:15", "2026-08-18T10:45"]];
    toTuesday("Sara Lin");
    expect(await screen.findByRole("button", { name: "9:00 AM" })).toBeInTheDocument();
    expect(chip("10:00 AM")).not.toBeInTheDocument();
    // Ehab has the viewer's 2:30.
    expect(chip("2:30 PM")).not.toBeInTheDocument();
    expect(day("Tuesday, August 18")).toHaveAccessibleName("Tuesday, August 18, 2 sessions");
    expect(line()).toBeEmptyDOMElement();
  });

  it("offers an instead free for both, once it's known, and says they're busy beside the viewer's overlap", async () => {
    serveOwn([E_18]);
    busyTimes.sara = [["2026-08-18T14:00", "2026-08-18T15:45"]];
    const { landing, land } = held();
    answer = () => landing;
    toTuesday("Sara Lin");
    typeTime("14:30");
    expect(screen.getByText(/Overlaps with Ehab/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /instead$/ })).not.toBeInTheDocument();
    expect(line()).toHaveTextContent("Checking Sara's calendar…");
    land();
    expect(await screen.findByRole("button", { name: "Use 4:00 PM instead" })).toBeInTheDocument();
    expect(line()).toHaveTextContent("Sara is busy then.");
  });

  it("doesn't repeat an overlap with their shared session, only what they have after it", async () => {
    busyTimes.ehab = [["2026-08-18T14:30", "2026-08-18T15:20"]];
    toTuesday("Ehab Badawi");
    typeTime("14:30");
    expect(await screen.findByRole("button", { name: /instead$/ })).toBeInTheDocument();
    expect(line()).toBeEmptyDOMElement();
    // Another session right after it, which the backend joins to it.
    busyTimes.ehab = [["2026-08-18T14:30", "2026-08-18T16:00"]];
    await refetch();
    typeTime("15:00");
    await waitFor(() => expect(line()).toHaveTextContent("This will overlap with a time Ehab is not available."));
    typeTime("14:30");
    expect(line()).toBeEmptyDOMElement();
  });

  it("sees past midnight at the end of a month", async () => {
    busyTimes.sara = [["2026-09-01T00:00", "2026-09-01T01:00"]];
    toTuesday("Sara Lin");
    fireEvent.click(day("Monday, August 31"));
    typeTime("23:30");
    await waitFor(() => expect(line()).toHaveTextContent("This will overlap with a time Sara is not available."));
    expect(asked).toEqual(["sara 2026-08"]);
  });

  it("says when a time meets theirs, and still schedules it", async () => {
    busyTimes.sara = [["2026-08-18T10:00", "2026-08-18T11:00"]];
    toTuesday("Sara Lin");
    typeTime("10:30");
    await waitFor(() => expect(line()).toHaveTextContent("Sara is busy then."));
    typeTime("09:30");
    expect(line()).toHaveTextContent("This will overlap with a time Sara is not available.");
    expect(screen.queryByText(/Overlaps with/)).not.toBeInTheDocument();
    typeTime("11:00");
    expect(line()).toBeEmptyDOMElement();
    typeTime("10:30");
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    next();
    expect(button("Schedule session")).toBeEnabled();
  });

  it("says it's checking, and suggests nothing yet", async () => {
    answer = () => new Promise(() => {});
    toTuesday("Sara Lin");
    expect(line()).toHaveTextContent("Checking Sara's calendar…");
    expect(chip("9:00 AM")).not.toBeInTheDocument();
    typeTime("09:00");
    next();
    expect(button("Schedule session")).toBeEnabled();
  });

  it("says it couldn't be checked, and goes by the viewer's own", async () => {
    answer = () => Promise.reject(new Error("boom"));
    toTuesday("Sara Lin");
    await waitFor(() => expect(line()).toHaveTextContent("Couldn't check Sara's calendar."));
    expect(button("9:00 AM")).toBeInTheDocument();
    expect(chip("2:30 PM")).not.toBeInTheDocument();
  });

  it("says a day too far ahead isn't known, and goes by the viewer's own", async () => {
    toTuesday("Sara Lin");
    for (let i = 0; i < 3; i += 1) nextMonth();
    fireEvent.click(day("Friday, November 20"));
    await waitFor(() => expect(line()).toHaveTextContent("Sara's busy times aren't known this far ahead."));
    expect(button("9:00 AM")).toBeInTheDocument();
    nextMonth();
    fireEvent.click(day("Tuesday, December 1"));
    expect(line()).toHaveTextContent("Sara's busy times aren't known this far ahead.");
    await settle();
    expect(asked).not.toContain("sara 2026-12");
  });

  it("still skips what's known on the day the busy times stop", async () => {
    busyTimes.sara = [["2026-11-15T09:00", "2026-11-15T09:50"]];
    toTuesday("Sara Lin");
    for (let i = 0; i < 3; i += 1) nextMonth();
    fireEvent.click(day("Sunday, November 15"));
    await waitFor(() => expect(line()).toHaveTextContent("Sara's busy times aren't known this far ahead."));
    expect(button("10:00 AM")).toBeInTheDocument();
    expect(chip("9:00 AM")).not.toBeInTheDocument();
  });

  it("shows only the second person's times after a quick switch", async () => {
    busyTimes.priya = [["2026-08-18T09:00", "2026-08-18T10:00"]];
    busyTimes.sara = [["2026-08-18T11:00", "2026-08-18T12:00"]];
    const { landing, land } = held();
    answer = (who) => (who === "priya" ? landing : Promise.resolve());
    open();
    fireEvent.click(person("Priya Raman"));
    fireEvent.click(person("Sara Lin"));
    next();
    fireEvent.click(day("Tuesday, August 18"));
    expect(await screen.findByRole("button", { name: "9:00 AM" })).toBeInTheDocument();
    land();
    await settle();
    expect(button("9:00 AM")).toBeInTheDocument();
    expect(chip("11:00 AM")).not.toBeInTheDocument();
  });

  it("reads and says nothing for a session with yourself", async () => {
    serveRelationships([createMockRelationship({ id: "rel-me", coach_id: "me", coachee_id: "me" })]);
    open({ ...SCHEDULE, person: Some("me") });
    next();
    fireEvent.click(day("Tuesday, August 18"));
    typeTime("09:00");
    await settle();
    expect(asked).toEqual([]);
    expect(line()).toBeEmptyDOMElement();
    expect(button("10:00 AM")).toBeInTheDocument();
  });

  it("leaves out nothing when answering a request", async () => {
    busyTimes.sara = [["2026-08-20T09:00", "2026-08-20T10:00"]];
    open({
      kind: "answer",
      asked: createMockCoachingSessionRequest({ coaching_relationship_id: "rel-s", requested_start: "2026-08-20T14:00:00" }),
      requester: RELATIONSHIPS[3].participants[1],
      returnFocus: vi.fn(),
    });
    expect(await screen.findByRole("button", { name: "10:00 AM" })).toBeInTheDocument();
    expect(chip("9:00 AM")).not.toBeInTheDocument();
    expect(asked).toEqual(["sara 2026-08"]);
  });

  it("never counts the session being rescheduled", async () => {
    busyTimes.ehab = [["2026-08-18T09:00", "2026-08-18T10:00"]];
    open(reschedule(E_18));
    expect(await screen.findByRole("button", { name: "10:00 AM" })).toBeInTheDocument();
    expect(chip("9:00 AM")).not.toBeInTheDocument();
    expect(asked).toEqual(["ehab 2026-08 except e-18"]);
    typeTime("09:30");
    expect(line()).toHaveTextContent("Ehab is busy then.");
    expect(button("Reschedule session")).toBeEnabled();
  });
});

describe("NewSessionDialog: the usual time", () => {
  beforeEach(serveBusyTimes);

  const chooseSara = () => {
    open();
    fireEvent.click(person("Sara Lin"));
    next();
  };
  const usualDay = () => day("Thursday, August 20");

  it("fills in the day at once, and the time once the person's calendar is read", async () => {
    const { landing, land } = held();
    answer = () => landing;
    chooseSara();
    expect(usualDay()).toHaveAttribute("aria-pressed", "true");
    await settle();
    expect(startTime()).toHaveValue("");
    land();
    await waitFor(() => expect(startTime()).toHaveValue("09:00"));
  });

  it("fills in the time when the calendar can't be read", async () => {
    answer = () => Promise.reject(new Error("boom"));
    chooseSara();
    await waitFor(() => expect(startTime()).toHaveValue("09:00"));
  });

  it("leaves the time empty when the person is busy then, even once they're free", async () => {
    busyTimes.sara = [["2026-08-20T09:30", "2026-08-20T10:00"]];
    chooseSara();
    expect(await screen.findByRole("button", { name: "10:00 AM" })).toBeInTheDocument();
    expect(startTime()).toHaveValue("");
    busyTimes = {};
    await refetch();
    expect(button("9:00 AM")).toBeInTheDocument();
    expect(startTime()).toHaveValue("");
  });

  it("leaves the time empty when the viewer is busy then", async () => {
    serveOwn([...ALL, { ...P_18, id: "own", date: toSessionDate(at("2026-08-20T09:00")) }]);
    chooseSara();
    expect(await screen.findByRole("button", { name: "10:00 AM" })).toBeInTheDocument();
    expect(startTime()).toHaveValue("");
  });

  it("keeps the time when a later read finds the person busy", async () => {
    chooseSara();
    await waitFor(() => expect(startTime()).toHaveValue("09:00"));
    busyTimes.sara = [["2026-08-20T09:00", "2026-08-20T10:00"]];
    await refetch();
    await waitFor(() => expect(line()).toHaveTextContent("Sara is busy then."));
    expect(startTime()).toHaveValue("09:00");
  });

  it.each<[string, () => void, string, string]>([
    ["day", () => fireEvent.click(day("Friday, August 21")), "Friday, August 21", ""],
    ["time", () => typeTime("13:15"), "Thursday, August 20", "13:15"],
  ])("never replaces a %s chosen meanwhile", async (_, choose, onDay, time) => {
    const { landing, land } = held();
    answer = () => landing;
    chooseSara();
    choose();
    land();
    expect(await screen.findByRole("button", { name: "10:00 AM" })).toBeInTheDocument();
    expect(day(onDay)).toHaveAttribute("aria-pressed", "true");
    expect(startTime()).toHaveValue(time);
  });

  it("starts over with another person", async () => {
    busyTimes.ehab = [["2026-08-18T14:30", "2026-08-18T15:00"]];
    serveOwn(ALL.filter((s) => s !== E_18));
    open();
    fireEvent.click(person("Sara Lin"));
    expect(await screen.findByText("Thursday, August 20, 9:00 AM")).toBeInTheDocument();
    fireEvent.click(person("Ehab Badawi"));
    next();
    expect(day("Tuesday, August 18")).toHaveAttribute("aria-pressed", "true");
    await settle();
    expect(startTime()).toHaveValue("");
  });

  it("fills in for a person chosen beforehand too", async () => {
    open({ ...SCHEDULE, person: Some("sara") });
    expect(await screen.findByText("Thursday, August 20, 9:00 AM")).toBeInTheDocument();
  });
});

describe("NewSessionDialog: moving the overlapped session", () => {
  beforeEach(() => {
    serveBusyTimes();
    // The person being scheduled is busy all morning, which isn't the overlapped session's concern.
    busyTimes.sara = [["2026-08-18T08:00", "2026-08-18T12:00"]];
  });

  const toResolve = async () => {
    toTuesday("Sara Lin");
    typeTime("14:30");
    await waitFor(() => expect(asked).toEqual(["sara 2026-08"]));
    next();
    next();
    expect(screen.getByRole("heading", { name: "Resolve overlap" })).toBeInTheDocument();
  };

  it("reads its person only on that step, leaving that session out, and skips their times", async () => {
    busyTimes.ehab = [["2026-08-18T09:00", "2026-08-18T10:00"]];
    await toResolve();
    expect(await screen.findByRole("button", { name: "10:00 AM" })).toBeInTheDocument();
    expect(asked).toEqual(["sara 2026-08", "ehab 2026-08 except e-18"]);
    expect(chip("9:00 AM")).not.toBeInTheDocument();
    // The new session's time, then the viewer's own with Priya.
    expect(chip("2:30 PM")).not.toBeInTheDocument();
    expect(chip("4:30 PM")).not.toBeInTheDocument();
    expect(screen.queryByText(/Ehab's calendar|Ehab's busy times/)).not.toBeInTheDocument();
  });

  it("offers nothing while that person's calendar is being read", async () => {
    answer = (who) => (who === "ehab" ? new Promise(() => {}) : Promise.resolve());
    await toResolve();
    expect(screen.getByText("Checking Ehab's calendar…")).toBeInTheDocument();
    expect(chip("9:00 AM")).not.toBeInTheDocument();
    expect(button("keep both at 2:30 PM")).toBeEnabled();
  });

  it("goes by the viewer's own when that person's calendar can't be read", async () => {
    answer = (who) => (who === "ehab" ? Promise.reject(new Error("boom")) : Promise.resolve());
    await toResolve();
    expect(await screen.findByText("Couldn't check Ehab's calendar.")).toBeInTheDocument();
    expect(button("9:00 AM")).toBeInTheDocument();
    expect(chip("4:30 PM")).not.toBeInTheDocument();
  });

  it("says when a chosen time has since been taken", async () => {
    await toResolve();
    fireEvent.click(await screen.findByRole("button", { name: "10:00 AM" }));
    busyTimes.ehab = [["2026-08-18T10:00", "2026-08-18T11:00"]];
    await refetch();
    expect(await screen.findByText("Ehab is busy then.")).toBeInTheDocument();
    expect(chip("10:00 AM")).not.toBeInTheDocument();
  });

  it.each<[string, [string, string][], boolean]>([
    ["offers its old time", [], true],
    ["doesn't offer its old time when they have someone else's session then", [["2026-08-18T14:30", "2026-08-18T15:30"]], false],
  ])("moving a session onto another with the same person %s", async (_, elsewhere, offered) => {
    const [moved, onto] = [["2026-08-18T14:30", "2026-08-18T15:20"], ["2026-08-20T14:30", "2026-08-20T15:20"]] as [string, string][];
    serveOwn([E_18, { ...E_18, id: "e-20", date: toSessionDate(at(onto[0])) }]);
    busyTimes["ehab except e-18"] = [onto, ...elsewhere];
    busyTimes["ehab except e-20"] = [moved, ...elsewhere];
    open({ ...reschedule(E_18), target: Some(at(onto[0])) } as NewSessionRequest);
    fireEvent.click(await screen.findByRole("button", { name: "Tuesday, August 18" }));
    expect(await screen.findByRole("button", { name: "10:00 AM" })).toBeInTheDocument();
    await settle();
    expect(chip("2:30 PM") !== null).toBe(offered);
  });

  it("offers the old time of a session moved into the next month", async () => {
    const [moved, onto] = [["2026-08-31T14:30", "2026-08-31T15:20"], ["2026-09-01T14:30", "2026-09-01T15:20"]] as [string, string][];
    const moving = { ...E_18, date: toSessionDate(at(moved[0])) };
    serveOwn([moving, { ...E_18, id: "e-next", date: toSessionDate(at(onto[0])) }]);
    busyTimes["ehab except e-18"] = [onto];
    busyTimes["ehab except e-next"] = [moved];
    open({ ...reschedule(moving), target: Some(at(onto[0])) } as NewSessionRequest);
    fireEvent.click(await screen.findByRole("button", { name: "Monday, August 31" }));
    expect(await screen.findByRole("button", { name: "2:30 PM" })).toBeInTheDocument();
  });

  it("reads both months of a week that spans two", async () => {
    // Monday, August 31 to Sunday, September 6.
    serveOwn([{ ...E_18, date: toSessionDate(at("2026-09-01T14:30")) }]);
    open();
    fireEvent.click(person("Priya Raman"));
    next();
    nextMonth();
    fireEvent.click(day("Tuesday, September 1"));
    typeTime("14:30");
    next();
    next();
    await waitFor(() => expect(asked).toHaveLength(4));
    expect(asked.slice(2).sort()).toEqual(["ehab 2026-08 except e-18", "ehab 2026-09 except e-18"]);
  });

  it("reads nobody when that session isn't the viewer's to move", async () => {
    serveOwn([coachedBySomeoneElse(E_18)]);
    await toResolve();
    await settle();
    expect(asked).toEqual(["sara 2026-08"]);
    expect(within(screen.getByRole("dialog")).queryByText(/calendar/)).not.toBeInTheDocument();
  });
});
