import "../../../test-utils/backend-url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Settings } from "ts-luxon";
import { useRouter } from "next/navigation";
import { NewSessionDialog } from "@/components/ui/new-session/new-session-dialog";
import { NewSessionDialogHost } from "@/components/ui/new-session/new-session-dialog-host";
import {
  NewSessionDialogStoreProvider,
  useNewSessionDialogStore,
} from "@/lib/providers/new-session-dialog-store-provider";
import { useCoachingRelationshipList } from "@/lib/api/coaching-relationships";
import {
  CoachingSessionApi,
  useEnrichedCoachingSessionsForUser,
  useNearestEachCoachingSessions,
} from "@/lib/api/coaching-sessions";
import { CoachingSessionSeriesApi } from "@/lib/api/coaching-session-series";
import { useOAuthConnections } from "@/lib/api/oauth-connection";
import { useOrganizationList } from "@/lib/api/organizations";
import { toast } from "@/lib/toast";
import { EntityApiError } from "@/types/entity-api-error";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { None, Some } from "@/types/option";
import { createMockSession } from "../../../test-utils";
import { FreshCache } from "../../../test-utils/move-requests";
import { ALL, coachedBySomeoneElse, NEAREST, NOW, RELATIONSHIPS, ZONE, at } from "../../../lib/scheduling/roster";

vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ userId: "me", isACoach: true, canScheduleSessions: true, userSession: { id: "me", timezone: "America/Chicago" } }),
}));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/api/coaching-relationships", () => ({ useCoachingRelationshipList: vi.fn() }));
vi.mock("@/lib/api/organizations", () => ({ useOrganizationList: vi.fn() }));
vi.mock("@/lib/api/oauth-connection", () => ({ useOAuthConnections: vi.fn() }));
vi.mock("@/lib/api/users", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/users")>()),
  useUser: () => ({
    user: { id: "me", default_coaching_session_duration_minutes: 50, working_hours_start: "09:00", working_hours_end: "17:00" },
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

function serveOrganizations(organizations: { id: string; name: string; archived_at?: string }[]) {
  vi.mocked(useOrganizationList).mockReturnValue({
    organizations,
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof useOrganizationList>);
}

function apiError(status?: number, data?: unknown): EntityApiError {
  const axiosLike = Object.assign(new Error("Request failed"), {
    isAxiosError: true,
    response: status !== undefined ? { status, statusText: "Error", data } : undefined,
  });
  return new EntityApiError("POST", "/coaching_sessions", axiosLike);
}

const originalNow = Settings.now;

beforeEach(() => {
  vi.clearAllMocks();
  Settings.now = () => NOW.toMillis();
  viewport(true);
  vi.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<typeof useRouter>);
  serveRelationships(RELATIONSHIPS);
  serveOrganizations([{ id: "org-1", name: "Acme Corp" }]);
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
  render(<NewSessionDialog request={{ kind: "schedule", date, person: None, ask: None }} onClose={onClose} />, { wrapper: FreshCache });
  return onClose;
}

const rail = () => within(screen.getByRole("list", { name: "Steps" }));
const railRow = (label: string) => rail().getAllByRole("listitem").find((row) => row.textContent?.startsWith(label));
const next = () => fireEvent.click(screen.getByRole("button", { name: "Next step" }));
// Cards are named by their avatar initials, then the name and sub-line.
const person = (name: string) => screen.getByRole("button", { name: new RegExp(name) });
const day = (label: string) => screen.getByRole("button", { name: new RegExp(`^${label}(,|$)`) });
const typeTime = (value: string) => fireEvent.change(screen.getByLabelText("Start time"), { target: { value } });

/** Sara's usual time fills in once her calendar is read. */
const usualTime = () => screen.findByText("Thursday, August 20, 9:00 AM");

/** Priya at Tuesday 2:30 PM, which overlaps Ehab's series session. */
function toOverlap() {
  fireEvent.click(person("Priya Raman"));
  next();
  fireEvent.click(day("Tuesday, August 18"));
  typeTime("14:30");
}

describe("NewSessionDialog: Who", () => {
  it("opens on Who with the active people I coach, by activity", () => {
    renderDialog();
    expect(screen.getByRole("dialog", { name: "New session" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Who this session is with" })).toBeInTheDocument();
    expect(screen.getByText("1 of 3")).toBeInTheDocument();
    const cards = screen.getAllByRole("button", { name: /(Ehab Badawi|Priya Raman|Sara Lin|Dana Fox|Boss Person)/ });
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveTextContent("Ehab Badawiehab@example.comUsually Tuesdays, 2:30 PM");
    expect(cards[1]).toHaveTextContent("Priya Ramanpriya@example.comLast session Aug 10");
    expect(cards[2]).toHaveTextContent("Sara Linsara@example.comUsually Thursdays, 9:00 AM");
    expect(screen.getByRole("button", { name: "Show everyone (+1 inactive)" })).toBeInTheDocument();
    expect(railRow("Who")).toHaveTextContent("Choose a person");
  });

  it("shows inactive people on request", () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Show everyone (+1 inactive)" }));
    expect(person("Dana Fox")).toHaveTextContent("Last session Jun 1");
  });

  it("marks every rail row: a check when done, an empty circle otherwise", async () => {
    viewport(true);
    renderDialog();
    fireEvent.click(person("Sara Lin"));
    await usualTime();
    const rows = within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
    const marks = rows.map((row) => [...row.querySelectorAll("[data-step-mark]")].map((m) => m.getAttribute("data-step-mark")));
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^Who/),
      expect.stringMatching(/^When/),
      expect.stringMatching(/^Repeats/),
    ]);
    expect(marks).toEqual([["done"], ["done"], ["pending"]]);
  });

  it("marks the pick in the rail and summarizes what will be created", () => {
    renderDialog();
    fireEvent.click(person("Sara Lin"));
    expect(person("Sara Lin")).toHaveAttribute("aria-pressed", "true");
    expect(railRow("Who")).toHaveTextContent("Sara Lin");
    expect(screen.getByText("Scheduling will create")).toBeInTheDocument();
    expect(screen.getByText("1 session with Sara")).toBeInTheDocument();
    expect(screen.getByText("Google Meet link included")).toBeInTheDocument();
  });

  function serveConnections(connections: { provider: string }[] | null) {
    vi.mocked(useOAuthConnections).mockReturnValue({
      connections,
      isLoading: connections === null,
      isError: undefined,
      refresh: vi.fn(),
    } as unknown as ReturnType<typeof useOAuthConnections>);
  }

  it("warns without a connected provider and links to Settings in a new tab", () => {
    serveConnections([]);
    renderDialog();
    fireEvent.click(person("Sara Lin"));
    expect(screen.getByText("1 session with Sara")).toBeInTheDocument();
    expect(screen.queryByText(/link included/)).not.toBeInTheDocument();
    expect(screen.getByText(/No meeting link\. Connect Google Meet or Zoom in/)).toBeInTheDocument();
    const settings = screen.getByRole("link", { name: "Settings (opens in a new tab)" });
    expect(settings).toHaveAttribute("href", "/settings/integrations");
    expect(settings).toHaveAttribute("target", "_blank");
  });

  it("says nothing about the meeting link while connections load", () => {
    serveConnections(null);
    renderDialog();
    fireEvent.click(person("Sara Lin"));
    expect(screen.getByText("1 session with Sara")).toBeInTheDocument();
    expect(screen.queryByText(/link included/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No meeting link/)).not.toBeInTheDocument();
  });

  it("rereads connections on open and when the user returns to the tab", () => {
    renderDialog();
    expect(useOAuthConnections).toHaveBeenCalledWith({ fresh: true });
  });

  it("says so when there's no one to schedule with", () => {
    serveRelationships(RELATIONSHIPS.filter((r) => r.coach_id !== "me"));
    renderDialog();
    expect(screen.getByText("You have nobody to schedule with in this organization yet.")).toBeInTheDocument();
  });
});

describe("NewSessionDialog: organization", () => {
  const SARA_ONLY = RELATIONSHIPS.filter((r) => r.id === "rel-s");

  beforeEach(() => {
    serveOrganizations([
      { id: "org-2", name: "Refactor Group" },
      { id: "org-1", name: "Acme Corp" },
      { id: "org-3", name: "Old Co", archived_at: "2026-01-01T00:00:00Z" },
    ]);
    vi.mocked(useCoachingRelationshipList).mockImplementation(
      (organizationId) =>
        ({
          relationships: organizationId === "org-2" ? SARA_ONLY : RELATIONSHIPS,
          isLoading: false,
          isError: undefined,
          refresh: vi.fn(),
        }) as unknown as ReturnType<typeof useCoachingRelationshipList>
    );
  });

  const organization = () => screen.getByRole("combobox", { name: "Organization" });

  it("has no organization choice for someone in one organization", () => {
    serveOrganizations([{ id: "org-1", name: "Acme Corp" }]);
    renderDialog();
    expect(screen.queryByRole("combobox", { name: "Organization" })).not.toBeInTheDocument();
  });

  it("starts on the current organization and lists only active ones", () => {
    renderDialog();
    expect(organization()).toHaveTextContent("Acme Corp");
    fireEvent.keyDown(organization(), { key: "Enter" });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Acme Corp", "Refactor Group"]);
  });

  it("starts on an active organization when the header's is archived", () => {
    serveOrganizations([
      { id: "org-1", name: "Acme Corp", archived_at: "2026-01-01T00:00:00Z" },
      { id: "org-2", name: "Refactor Group" },
      { id: "org-4", name: "Zeta" },
    ]);
    renderDialog();
    expect(organization()).toHaveTextContent("Refactor Group");
    expect(person("Sara Lin")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ehab Badawi/ })).not.toBeInTheDocument();
  });

  it("lists the chosen organization's people and drops the pick", () => {
    renderDialog();
    fireEvent.click(person("Ehab Badawi"));
    fireEvent.keyDown(organization(), { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name: "Refactor Group" }));
    expect(organization()).toHaveTextContent("Refactor Group");
    expect(screen.queryByRole("button", { name: /Ehab Badawi/ })).not.toBeInTheDocument();
    expect(person("Sara Lin")).toHaveAttribute("aria-pressed", "false");
    expect(railRow("Who")).toHaveTextContent("Choose a person");
  });
});

describe("NewSessionDialog: When", () => {
  it("prefills the person's usual day and time, the default duration and free suggestions", async () => {
    renderDialog();
    fireEvent.click(person("Sara Lin"));
    next();
    expect(screen.getByRole("heading", { name: "When" })).toBeInTheDocument();
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    expect(day("Thursday, August 20")).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(screen.getByLabelText("Start time")).toHaveValue("09:00"));
    expect(screen.getByRole("button", { name: "9:00 AM" })).toHaveAttribute("aria-pressed", "true");
    for (const time of ["10:00 AM", "11:00 AM", "12:00 PM", "2:30 PM"]) {
      expect(screen.getByRole("button", { name: time })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "50 min" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Nothing else on Thursday, August 20.")).toBeInTheDocument();
    expect(railRow("When")).toHaveTextContent("Thursday, August 20, 9:00 AM");
  });

  it("starts on a requested date", async () => {
    renderDialog(Some(at("2026-08-19T00:00")));
    fireEvent.click(person("Ehab Badawi"));
    next();
    expect(day("Wednesday, August 19")).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(screen.getByLabelText("Start time")).toHaveValue("14:30"));
  });

  it("marks busy days and lists a picked day's sessions", () => {
    renderDialog();
    fireEvent.click(person("Priya Raman"));
    next();
    expect(screen.getByLabelText("Start time")).toHaveValue("");
    expect(railRow("When")).toHaveTextContent("Set a date and time");
    expect(day("Tuesday, August 18")).toHaveAccessibleName("Tuesday, August 18, 2 sessions");
    fireEvent.click(day("Tuesday, August 18"));
    expect(screen.getByText("Already on Tuesday, August 18")).toBeInTheDocument();
  });

  it("flags an overlap, adds Resolve overlap, and offers the next free time", async () => {
    renderDialog();
    toOverlap();
    expect(screen.getByText(/Overlaps with Ehab, 2:30–3:20 PM/)).toBeInTheDocument();
    expect(screen.getByText("2 of 4")).toBeInTheDocument();
    expect(railRow("Resolve overlap")).toHaveTextContent("Choose a new time for Ehab");
    fireEvent.click(await screen.findByRole("button", { name: "Use 3:30 PM instead" }));
    expect(screen.getByLabelText("Start time")).toHaveValue("15:30");
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    expect(railRow("Resolve overlap")).toBeUndefined();
  });
});

describe("NewSessionDialog: Repeat", () => {
  async function toRepeat() {
    renderDialog();
    fireEvent.click(person("Sara Lin"));
    await usualTime();
    next();
    next();
  }

  it("doesn't repeat by default, and confirms one session on the last step", async () => {
    await toRepeat();
    expect(screen.getByRole("heading", { name: "Repeat" })).toBeInTheDocument();
    expect(screen.getByText("3 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Doesn't repeat" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Next step" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Schedule session" })).toBeEnabled();
  });

  it("repeats weekly on the start weekday, for 8 sessions", async () => {
    await toRepeat();
    fireEvent.click(screen.getByRole("button", { name: "Weekly" }));
    expect(screen.getByRole("button", { name: "Thursday" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("spinbutton", { name: "Number of sessions" })).toHaveValue(8);
    expect(railRow("Repeats")).toHaveTextContent("Weekly, for 8 sessions");
    expect(screen.getByText("8 sessions with Sara")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Schedule 8 sessions" })).toBeEnabled();
  });

  it("names the last session beside the count, and follows it", async () => {
    await toRepeat();
    fireEvent.click(screen.getByRole("button", { name: "Weekly" }));
    expect(screen.getByText("sessions, the last on Thu, Oct 8")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Number of sessions" }), { target: { value: "2" } });
    expect(screen.getByText("sessions, the last on Thu, Aug 27")).toBeInTheDocument();
  });

  it("blocks an invalid end with one inline message", async () => {
    await toRepeat();
    fireEvent.click(screen.getByRole("button", { name: "Weekly" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Number of sessions" }), { target: { value: "0" } });
    expect(screen.getByText("Enter at least 1 session.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Schedule/ })).toBeDisabled();
  });
});

describe("NewSessionDialog: Resolve overlap", () => {
  function toResolve() {
    const onClose = renderDialog();
    toOverlap();
    next();
    next();
    return onClose;
  }

  it("asks how to resolve before it can confirm", () => {
    toResolve();
    expect(screen.getByRole("heading", { name: "Resolve overlap" })).toBeInTheDocument();
    expect(
      screen.getByText("Ehab's session on Tue 18 at 2:30 PM overlaps the new one. Move it to:")
    ).toBeInTheDocument();
    expect(screen.getByText("4 of 4")).toBeInTheDocument();
    expect(screen.getByText("Choose a new time for Ehab, or keep both.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Schedule session" })).not.toBeInTheDocument();
    expect(day("Tuesday, August 18")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "2:30 PM" })).not.toBeInTheDocument();
  });

  it("suggests a few times and takes an exact one, saying when it's taken or over", async () => {
    toResolve();
    expect(await screen.findByRole("button", { name: "9:00 AM" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^\d{1,2}:\d\d [AP]M$/ }).length).toBeLessThanOrEqual(5);
    // It overlaps the session being scheduled, which informs and never blocks.
    typeTime("14:15");
    expect(screen.getByRole("status")).toHaveTextContent("You have another session then.");
    expect(screen.getByRole("button", { name: "Schedule session" })).toBeEnabled();
    fireEvent.click(day("Monday, August 17"));
    expect(railRow("Resolve overlap")).toHaveTextContent("Move Ehab to Mon 17, 2:15 PM");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    // It's 10 AM.
    typeTime("09:00");
    expect(screen.getByText("That time has passed. Choose a later one.")).toBeInTheDocument();
    expect(screen.getByLabelText("Start time")).toHaveValue("09:00");
    expect(railRow("Resolve overlap")).toHaveTextContent("Choose a new time for Ehab");
    expect(screen.queryByRole("button", { name: "Schedule session" })).not.toBeInTheDocument();
  });

  it("creates the session, then moves the other one", async () => {
    const onClose = toResolve();
    typeTime("15:30");
    expect(railRow("Resolve overlap")).toHaveTextContent("Move Ehab to Tue 18, 3:30 PM");
    fireEvent.click(screen.getByRole("button", { name: "Schedule session" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        coaching_relationship_id: "rel-p",
        date: "2026-08-18T19:30:00",
        duration_minutes: 50,
        provider: "google",
      })
    );
    expect(move).toHaveBeenCalledWith("e-18", expect.objectContaining({ date: "2026-08-18T20:30:00" }));
    expect(create.mock.invocationCallOrder[0]).toBeLessThan(move.mock.invocationCallOrder[0]);
    expect(toast.success).toHaveBeenCalledWith(
      "Scheduled · Priya Raman · Tuesday, August 18 · 2:30 PM · 50 min · Ehab moves to Tue 18, 3:30 PM"
    );
  });

  it("asks again when the new time changes but still overlaps the same session", async () => {
    toResolve();
    typeTime("15:30");
    fireEvent.click(screen.getByRole("button", { name: "Previous step" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous step" }));
    typeTime("14:45");
    expect(railRow("Resolve overlap")).toHaveTextContent("Choose a new time for Ehab");
    next();
    next();
    expect(screen.getByText("Choose a new time for Ehab, or keep both.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Schedule session" })).not.toBeInTheDocument();
  });

  it("asks again when the duration changes", async () => {
    toResolve();
    typeTime("15:30");
    fireEvent.click(screen.getByRole("button", { name: "Previous step" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous step" }));
    fireEvent.click(screen.getByRole("button", { name: "60 min" }));
    expect(railRow("Resolve overlap")).toHaveTextContent("Choose a new time for Ehab");
  });

  it("keeps both without moving anything", async () => {
    const onClose = toResolve();
    fireEvent.click(screen.getByRole("button", { name: /keep both at 2:30 PM/i }));
    expect(railRow("Resolve overlap")).toHaveTextContent("Keep both at 2:30 PM");
    fireEvent.click(screen.getByRole("button", { name: "Schedule session" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(move).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Scheduled · Priya Raman · Tuesday, August 18 · 2:30 PM · 50 min");
  });

  it("keeps the new session when the move fails", async () => {
    move.mockRejectedValue(apiError(500));
    const onClose = toResolve();
    typeTime("15:30");
    fireEvent.click(screen.getByRole("button", { name: "Schedule session" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Scheduled · Priya Raman · Tuesday, August 18 · 2:30 PM · 50 min");
    expect(toast.error).toHaveBeenCalledWith("Couldn't move Ehab's session · Reschedule it from the dashboard");
  });

  it("only keeps both when the other session isn't mine to move", () => {
    vi.mocked(useEnrichedCoachingSessionsForUser).mockReturnValue({
      enrichedSessions: ALL.map((s) =>
        s.id === "e-18" ? coachedBySomeoneElse(s) : s
      ),
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    } as unknown as ReturnType<typeof useEnrichedCoachingSessionsForUser>);
    toResolve();
    expect(screen.queryByRole("button", { name: "3:30 PM" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /keep both at 2:30 PM/i })).toBeInTheDocument();
  });
});

describe("NewSessionDialog: submit", () => {
  async function readyToSchedule() {
    const onClose = renderDialog();
    fireEvent.click(person("Sara Lin"));
    await usualTime();
    next();
    next();
    return onClose;
  }

  it("schedules one session and confirms it", async () => {
    const onClose = await readyToSchedule();
    fireEvent.click(screen.getByRole("button", { name: "Schedule session" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        coaching_relationship_id: "rel-s",
        date: "2026-08-20T14:00:00",
        duration_minutes: 50,
        provider: "google",
      })
    );
    expect(toast.success).toHaveBeenCalledWith("Scheduled · Sara Lin · Thursday, August 20 · 9:00 AM · 50 min");
  });

  it("schedules a weekly series", async () => {
    const onClose = await readyToSchedule();
    fireEvent.click(screen.getByRole("button", { name: "Weekly" }));
    fireEvent.click(screen.getByRole("button", { name: "Schedule 8 sessions" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(create).not.toHaveBeenCalled();
    expect(createSeries).toHaveBeenCalledWith(
      {
        coaching_relationship_id: "rel-s",
        start_at: "2026-08-20T14:00:00",
        duration_minutes: 50,
        recurrence: { frequency: "weekly", by_weekdays: ["Thu"], count: 8 },
      },
      ZONE
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Scheduled · Sara Lin · Thursday, August 20 · 9:00 AM · 50 min · Weekly, for 8 sessions"
    );
  });

  it("creates once on a double click", async () => {
    const onClose = await readyToSchedule();
    const confirm = screen.getByRole("button", { name: "Schedule session" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("stays open with its choices on a retryable error", async () => {
    create.mockRejectedValue(apiError());
    const onClose = await readyToSchedule();
    fireEvent.click(screen.getByRole("button", { name: "Schedule session" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Couldn't create the session · Check your connection and try again")
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Repeat" })).toBeInTheDocument();
    expect(railRow("Who")).toHaveTextContent("Sara Lin");
    await waitFor(() => expect(screen.getByRole("button", { name: "Schedule session" })).toBeEnabled());
  });

  it("sends a revoked Google connection to Settings", async () => {
    create.mockRejectedValue(apiError(409, { error: "oauth_token_revoked", provider: "google" }));
    const onClose = await readyToSchedule();
    fireEvent.click(screen.getByRole("button", { name: "Schedule session" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/settings/integrations"));
    expect(toast.error).toHaveBeenCalledWith("Google Meet is disconnected · Reconnect it in Settings");
    expect(onClose).toHaveBeenCalled();
  });
});

describe("NewSessionDialog opened for a person", () => {
  it("starts with that person picked", () => {
    render(<NewSessionDialog request={{ kind: "schedule", date: None, person: Some("sara"), ask: None }} onClose={vi.fn()} />, { wrapper: FreshCache });
    expect(person("Sara Lin")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("1 session with Sara")).toBeInTheDocument();
  });

  it("prefills that person's usual day and time on When", async () => {
    render(<NewSessionDialog request={{ kind: "schedule", date: None, person: Some("sara"), ask: None }} onClose={vi.fn()} />, { wrapper: FreshCache });
    next();
    expect(day("Thursday, August 20")).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(screen.getByLabelText("Start time")).toHaveValue("09:00"));
  });

  it("prefills once the sessions it reads have loaded", async () => {
    vi.mocked(useNearestEachCoachingSessions).mockReturnValue({ sessions: [], isLoading: true, isError: undefined });
    const { rerender } = render(
      <NewSessionDialog request={{ kind: "schedule", date: None, person: Some("sara"), ask: None }} onClose={vi.fn()} />,
      { wrapper: FreshCache }
    );
    vi.mocked(useNearestEachCoachingSessions).mockReturnValue({ sessions: NEAREST, isLoading: false, isError: undefined });
    rerender(<NewSessionDialog request={{ kind: "schedule", date: None, person: Some("sara"), ask: None }} onClose={vi.fn()} />);
    next();
    expect(day("Thursday, August 20")).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(screen.getByLabelText("Start time")).toHaveValue("09:00"));
  });

  it("starts with nobody picked when no person is given", () => {
    renderDialog();
    expect(person("Sara Lin")).toHaveAttribute("aria-pressed", "false");
  });
});

describe("NewSessionDialog below 900px", () => {
  const summary = () => within(screen.getByRole("group", { name: "Summary" }));
  const pill = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));

  it("sums up who and when on every step, and what will be created on the last", () => {
    viewport(false);
    renderDialog();
    expect(summary().getByRole("button", { name: "Who: Choose a person to schedule a session with" })).toBeInTheDocument();
    fireEvent.click(person("Sara Lin"));
    pill();
    expect(screen.getByRole("heading", { name: "When" })).toBeInTheDocument();
    expect(day("Thursday, August 20")).toHaveAttribute("aria-pressed", "true");
    typeTime("10:00");
    expect(summary().getByRole("button", { name: "Who: Sara Lin" })).toBeInTheDocument();
    expect(summary().getByRole("button", { name: "When: Thu, Aug 20 at 10:00 AM" })).toHaveAttribute("aria-current", "step");
    expect(screen.queryByText("1 session with Sara")).not.toBeInTheDocument();
    pill();
    expect(screen.getByText("1 session with Sara")).toBeInTheDocument();
    expect(screen.getByText(/^Thu, Aug 20 at 10:00 AM · \d+ min · Doesn't repeat$/)).toBeInTheDocument();
  });

  it("goes back to a step from the summary, keeping what's chosen", () => {
    viewport(false);
    renderDialog();
    fireEvent.click(person("Sara Lin"));
    pill();
    fireEvent.click(summary().getByRole("button", { name: "Who: Sara Lin" }));
    expect(screen.getByRole("heading", { name: "Who this session is with" })).toBeInTheDocument();
    expect(summary().getByRole("button", { name: /^When: Thu, Aug 20/ })).toBeInTheDocument();
  });
});

describe("NewSessionDialogHost", () => {
  function Opener() {
    const openSchedule = useNewSessionDialogStore((state) => state.openSchedule);
    return (
      <button type="button" onClick={() => openSchedule(None, None)}>
        Open
      </button>
    );
  }

  it("opens from the store and starts fresh every time", () => {
    render(
      <NewSessionDialogStoreProvider>
        <Opener />
        <NewSessionDialogHost />
      </NewSessionDialogStoreProvider>
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    fireEvent.click(person("Sara Lin"));
    next();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("heading", { name: "Who this session is with" })).toBeInTheDocument();
    expect(person("Sara Lin")).toHaveAttribute("aria-pressed", "false");
  });
});
