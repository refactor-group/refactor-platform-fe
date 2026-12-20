import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DateTime, Settings } from "ts-luxon";
import { Some, None, type Option } from "@/types/option";
import { CoachingSessionTitle } from "@/components/ui/coaching-sessions/coaching-session-title";
import { RelationshipKind } from "@/types/coaching-relationship";
import { mockParticipants } from "../../../test-utils";
import { mockTimezoneDisplay } from "../../../test-utils/timezone-display";

const mockUpdateTitle = vi.fn();
const mockRefresh = vi.fn();
const mockToastError = vi.fn();

vi.mock("@/lib/toast", () => ({
  toast: Object.assign(vi.fn(), { error: (...args: unknown[]) => mockToastError(...args) }),
}));

let sessionTitle: Option<string> = None;
let goalTitle = "";
let topicBodies: string[] = [];
let presenceUsers = new Map<string, unknown>();
let displayZone = "America/Chicago";
let zonesDiffer = false;
let sessionDate = "2026-06-08T10:00:00.000Z";

vi.mock("@/lib/hooks/use-user-timezone", () => ({
  useUserTimezone: () => displayZone,
  useProfileTimezone: () => displayZone,
}));

vi.mock("@/lib/hooks/use-timezone-display", () => ({
  useTimezoneDisplay: () => mockTimezoneDisplay({ displayZone, awayZone: zonesDiffer ? Some("Europe/Lisbon") : None }),
}));

vi.mock("@/lib/hooks/use-media-query", () => ({
  useMediaQuery: () => Some(true),
}));

vi.mock("@/lib/hooks/use-current-coaching-session", () => ({
  useCurrentCoachingSession: vi.fn(() => ({
    currentCoachingSessionId: "session-1",
    currentCoachingSession: {
      id: "session-1",
      coaching_relationship_id: "rel-1",
      date: sessionDate,
      duration_minutes: 60,
      title: sessionTitle,
    },
    get loadedCoachingSession() {
      return Some(this.currentCoachingSession);
    },
    isLoading: false,
    isError: false,
    refresh: mockRefresh,
  })),
}));

vi.mock("@/lib/hooks/use-current-coaching-relationship", () => ({
  useCurrentCoachingRelationship: vi.fn(() => ({
    currentCoachingRelationshipId: "rel-1",
    currentCoachingRelationship: {
      id: "rel-1",
      coach_id: "coach-1",
      coachee_id: "coachee-1",
      organization_id: "org-1",
      participants: mockParticipants("coach-1", "coachee-1", RelationshipKind.Coaching, {
        coach: { first_name: "Jordan", last_name: "Smith" },
        coachee: { first_name: "Alex", last_name: "Chen" },
      }),
    },
    isLoading: false,
    isError: false,
    setCurrentCoachingRelationshipId: vi.fn(),
    refresh: vi.fn(),
  })),
}));

vi.mock("@/lib/api/goals", () => ({
  useGoalsBySession: vi.fn(() => ({
    goals: goalTitle ? [{ title: goalTitle }] : [],
    isLoading: false,
    isError: false,
    refresh: vi.fn(),
  })),
}));

vi.mock("@/lib/api/coaching-session-topics", () => ({
  useCoachingSessionTopicList: vi.fn(() => ({
    topics: topicBodies.map((body) => ({ body })),
    isLoading: false,
    isError: false,
    refresh: vi.fn(),
  })),
}));

vi.mock("@/lib/api/coaching-sessions", () => ({
  CoachingSessionApi: {
    updateTitle: (...args: unknown[]) => mockUpdateTitle(...args),
  },
}));

vi.mock("@/components/ui/coaching-sessions/editor-cache-context", () => ({
  useEditorCache: vi.fn(() => ({
    presenceState: { users: presenceUsers, currentUser: null, isLoading: false },
  })),
}));

vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: vi.fn((selector: (state: any) => any) =>
    selector({ userSession: { timezone: "America/Chicago" } })
  ),
}));

describe("CoachingSessionTitle — fallback resolution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionTitle = None;
    goalTitle = "";
    topicBodies = [];
    mockUpdateTitle.mockResolvedValue(undefined);
    mockRefresh.mockResolvedValue(undefined);
  });

  it("shows the human title when set", () => {
    sessionTitle = Some("Quarterly planning");
    render(<CoachingSessionTitle locale="en-US" />);
    expect(screen.getByText("Quarterly planning")).toBeInTheDocument();
  });

  it("falls back to the first topic (display order) ahead of the goal when unset", () => {
    sessionTitle = None;
    topicBodies = ["Career direction", "Team conflict"];
    goalTitle = "Improve leadership";
    render(<CoachingSessionTitle locale="en-US" />);
    expect(screen.getByText("Career direction")).toBeInTheDocument();
    expect(screen.queryByText("Improve leadership")).not.toBeInTheDocument();
  });

  it("falls back to the linked goal title when unset and no topics", () => {
    sessionTitle = None;
    goalTitle = "Improve leadership";
    render(<CoachingSessionTitle locale="en-US" />);
    expect(screen.getByText("Improve leadership")).toBeInTheDocument();
  });

  it("shows the 'Untitled' placeholder when unset and no topic/goal", () => {
    sessionTitle = None;
    goalTitle = "";
    topicBodies = [];
    render(<CoachingSessionTitle locale="en-US" />);
    // Never an empty heading — the page shows the "Untitled" placeholder.
    expect(screen.getByText("Untitled")).toBeInTheDocument();
    // The add-title affordance remains for an untitled session.
    expect(
      screen.getByRole("button", { name: "Add a title" })
    ).toBeInTheDocument();
  });

  it("sets a non-empty document.title for an untitled session", () => {
    sessionTitle = None;
    goalTitle = "";
    topicBodies = [];
    render(<CoachingSessionTitle locale="en-US" />);
    expect(document.title).toBe("Untitled");
  });

  it("sets document.title to the human title when set", () => {
    sessionTitle = Some("Quarterly planning");
    render(<CoachingSessionTitle locale="en-US" />);
    expect(document.title).toBe("Quarterly planning");
  });

  it("renders both participant names", () => {
    render(<CoachingSessionTitle locale="en-US" />);
    expect(screen.getByText("Jordan Smith")).toBeInTheDocument();
    expect(screen.getByText("Alex Chen")).toBeInTheDocument();
  });
});

describe("CoachingSessionTitle — save wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionTitle = None;
    goalTitle = "";
    topicBodies = [];
    mockUpdateTitle.mockResolvedValue(undefined);
    mockRefresh.mockResolvedValue(undefined);
  });

  it("commits a new title as Some and refreshes", async () => {
    render(<CoachingSessionTitle locale="en-US" />);
    fireEvent.click(screen.getByRole("button", { name: /add a title/i }));
    const input = screen.getByRole("textbox", { name: /session title/i });
    fireEvent.change(input, { target: { value: "New plan" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(mockUpdateTitle).toHaveBeenCalledTimes(1));
    expect(mockUpdateTitle).toHaveBeenCalledWith("session-1", Some("New plan"));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it("commits an emptied title as None (clear)", async () => {
    sessionTitle = Some("Old title");
    render(<CoachingSessionTitle locale="en-US" />);
    fireEvent.click(screen.getByRole("button", { name: /edit title/i }));
    const input = screen.getByRole("textbox", { name: /session title/i });
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(mockUpdateTitle).toHaveBeenCalledTimes(1));
    expect(mockUpdateTitle).toHaveBeenCalledWith("session-1", None);
  });

  it("shows an error toast when the save fails", async () => {
    mockUpdateTitle.mockRejectedValue(new Error("network down"));
    render(<CoachingSessionTitle locale="en-US" />);
    fireEvent.click(screen.getByRole("button", { name: /add a title/i }));
    const input = screen.getByRole("textbox", { name: /session title/i });
    fireEvent.change(input, { target: { value: "New plan" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith("Couldn't save the title")
    );
    // The save attempt still resolves (rejection is caught, not propagated).
    expect(mockUpdateTitle).toHaveBeenCalledTimes(1);
  });
});

describe("CoachingSessionTitle — presence", () => {
  type Status = "connected" | "disconnected";
  const presence = (userId: string, relationshipRole: string, status: Status) => ({
    userId,
    name: userId,
    relationshipRole,
    color: "#000",
    lastSeen: new Date(),
    status,
    isConnected: status === "connected",
  });
  const dot = (name: string) => screen.getByText(name).querySelector('[role="status"]');

  beforeEach(() => {
    presenceUsers = new Map();
  });

  // Each kind's roles as its participants announce them; a stale client may still
  // announce the kind the relationship had before a switch.
  const KINDS = [
    { kind: "coaching", coachRole: "coach", coacheeRole: "coachee" },
    { kind: "colleague", coachRole: "colleague", coacheeRole: "colleague" },
    { kind: "switched to colleague, stale coaching roles", coachRole: "coach", coacheeRole: "coachee" },
    { kind: "reversed, stale roles", coachRole: "coachee", coacheeRole: "coach" },
  ];
  const PRESENT: { here: Record<"coach" | "coachee", Status | "absent"> }[] = [
    { here: { coach: "absent", coachee: "absent" } },
    { here: { coach: "connected", coachee: "absent" } },
    { here: { coach: "absent", coachee: "connected" } },
    { here: { coach: "connected", coachee: "connected" } },
    { here: { coach: "disconnected", coachee: "connected" } },
    { here: { coach: "connected", coachee: "disconnected" } },
  ];

  describe.each(KINDS)("$kind", ({ coachRole, coacheeRole }) => {
    it.each(PRESENT)("coach $here.coach, coachee $here.coachee", ({ here }) => {
      if (here.coach !== "absent") presenceUsers.set("coach-1", presence("coach-1", coachRole, here.coach));
      if (here.coachee !== "absent") presenceUsers.set("coachee-1", presence("coachee-1", coacheeRole, here.coachee));
      render(<CoachingSessionTitle locale="en-US" />);
      expect(dot("Jordan Smith")).toHaveAccessibleName(here.coach === "connected" ? "Online" : "Offline");
      expect(dot("Alex Chen")).toHaveAccessibleName(here.coachee === "connected" ? "Online" : "Offline");
    });
  });

  it("ignores someone who isn't a participant", () => {
    presenceUsers.set("admin-1", presence("admin-1", "coach", "connected"));
    render(<CoachingSessionTitle locale="en-US" />);
    expect(dot("Jordan Smith")).toHaveAccessibleName("Offline");
    expect(dot("Alex Chen")).toHaveAccessibleName("Offline");
  });
});

describe("CoachingSessionTitle — date, time and zone", () => {
  const originalNow = Settings.now;
  // A week before the session: noon, Monday Jun 1 2026, in Chicago.
  const NOW = DateTime.fromISO("2026-06-01T17:00:00Z").toMillis();
  const metaLine = () => screen.getByText("Jordan Smith").closest("p") as HTMLElement;

  beforeEach(() => {
    Settings.now = () => NOW;
    sessionTitle = None;
    displayZone = "America/Chicago";
    zonesDiffer = true;
  });

  afterEach(() => {
    Settings.now = originalNow;
    displayZone = "America/Chicago";
    zonesDiffer = false;
    sessionDate = "2026-06-08T10:00:00.000Z";
  });

  it("shows no separator and no chip without a usable date", () => {
    sessionDate = "";
    render(<CoachingSessionTitle />);
    expect(metaLine()).not.toHaveTextContent("·");
    expect(screen.queryByRole("button", { name: /Time zone/ })).toBeNull();
  });

  it("reserves the chip's height on the meta line below the modal breakpoint", () => {
    render(<CoachingSessionTitle />);
    expect(metaLine()).toHaveClass("min-h-11", "modal:min-h-0");
  });

  it("names no zone and reserves no chip height while the zones match", () => {
    zonesDiffer = false;
    render(<CoachingSessionTitle />);
    expect(metaLine()).toHaveTextContent(/Scheduled for Jun 8 at 5:00 AM$/);
    expect(screen.queryByRole("button", { name: /Time zone/ })).toBeNull();
    expect(metaLine()).not.toHaveTextContent(/CDT|CST|Chicago/);
    expect(metaLine()).not.toHaveClass("min-h-11");
  });

  it.each([
    ["America/Chicago", "Scheduled for Jun 8 at 5:00 AM", "Chicago", /CDT|CST/],
    ["Europe/Lisbon", "Scheduled for Jun 8 at 11:00 AM", "Lisbon", /5:00 AM|Chicago/],
  ])("reads the time in %s with the chip after it and no abbreviation", (zone, when, city, absent) => {
    displayZone = zone;
    render(<CoachingSessionTitle />);
    const chip = screen.getByRole("button", { name: `Time zone: showing ${city} time` });
    const clock = screen.getByText(when.slice(when.lastIndexOf("at ")));
    // The clock time and chip wrap as one piece.
    expect(clock).toContainElement(chip);
    expect(clock).toHaveClass("whitespace-nowrap");
    expect(clock.parentElement!.textContent).toBe(`${when}${city} time`);
    expect((clock.firstChild as Node).compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chip).toHaveTextContent(`${city} time`);
    expect(metaLine()).not.toHaveTextContent(absent);
  });
});
