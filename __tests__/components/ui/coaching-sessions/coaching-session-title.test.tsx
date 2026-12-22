import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DateTime, Settings } from "ts-luxon";
import { Some, None, type Option } from "@/types/option";
import type { CountdownState } from "@/lib/coaching-session-countdown";
import { CoachingSessionTitle } from "@/components/ui/coaching-sessions/coaching-session-title";
import {
  type CoachingRelationshipWithUserNames,
  defaultCoachingRelationshipWithUserNames,
  RelationshipKind,
} from "@/types/coaching-relationship";
import { mockParticipants } from "../../../test-utils";
import { mockTimezoneDisplay } from "../../../test-utils/timezone-display";

const mockUpdateTitle = vi.fn();
const mockRefresh = vi.fn();
const mockToastError = vi.fn();

vi.mock("@/lib/toast", () => ({
  toast: Object.assign(vi.fn(), { error: (...args: unknown[]) => mockToastError(...args) }),
}));

// Tuesday Aug 18 2026, 2:30 to 3:15 PM in Chicago.
const SESSION_DATE = "2026-08-18T19:30:00.000Z";
const at = (iso: string) => DateTime.fromISO(iso, { zone: "utc" });
const IDLE: CountdownState = { kind: "idle" };
const DAY_BEFORE = "2026-08-17T17:00:00";

let sessionTitle: Option<string> = None;
let sessionDate = SESSION_DATE;
let goalTitle = "";
let topicBodies: string[] = [];
let presenceUsers = new Map<string, unknown>();
let displayZone = "America/Chicago";
let zonesDiffer = false;
let sessionLoaded = true;
let relationshipLoaded = true;
// Replaces the loaded relationship, as the hook does while another one loads.
let relationshipStandIn: Option<CoachingRelationshipWithUserNames> = None;
let viewerId = "coach-1";
let cancelled = false;
let countdown: { state: CountdownState; now: DateTime } = { state: IDLE, now: at(DAY_BEFORE) };

vi.mock("@/lib/contexts/coaching-session-countdown-context", () => ({
  useCoachingSessionCountdown: () => countdown,
}));

vi.mock("@/lib/contexts/coaching-session-cancelled-context", () => ({
  useIsCoachingSessionCancelled: () => cancelled,
}));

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
      duration_minutes: 45,
      title: sessionTitle,
      move_request: None,
    },
    get loadedCoachingSession() {
      return sessionLoaded ? Some(this.currentCoachingSession) : None;
    },
    isLoading: false,
    isError: false,
    refresh: mockRefresh,
  })),
}));

vi.mock("@/lib/hooks/use-current-coaching-relationship", () => ({
  useCurrentCoachingRelationship: vi.fn(() => ({
    currentCoachingRelationshipId: "rel-1",
    currentCoachingRelationship: relationshipStandIn.some
      ? relationshipStandIn.val
      : relationshipLoaded
      ? {
          id: "rel-1",
          coach_id: "coach-1",
          coachee_id: "coachee-1",
          organization_id: "org-1",
          participants: mockParticipants("coach-1", "coachee-1", RelationshipKind.Coaching, {
            coach: { first_name: "Jordan", last_name: "Smith" },
            coachee: { first_name: "Alex", last_name: "Chen" },
          }),
        }
      : null,
    isLoading: false,
    isError: false,
    setCurrentCoachingRelationshipId: vi.fn(),
    refresh: vi.fn(),
  })),
}));

vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganizationId: "org-1" }),
}));

vi.mock("@/lib/api/relationship-activity", () => ({
  useRelationshipActivity: () => ({ kind: "loading" }),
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
  useAuthStore: vi.fn((selector: (state: unknown) => unknown) =>
    selector({ userId: viewerId, userSession: { id: viewerId, timezone: "America/Chicago" } })
  ),
}));

const originalNow = Settings.now;

beforeEach(() => {
  vi.clearAllMocks();
  Settings.now = () => countdown.now.toMillis();
  sessionTitle = None;
  sessionDate = SESSION_DATE;
  goalTitle = "";
  topicBodies = [];
  presenceUsers = new Map();
  displayZone = "America/Chicago";
  zonesDiffer = false;
  sessionLoaded = true;
  relationshipLoaded = true;
  relationshipStandIn = None;
  viewerId = "coach-1";
  cancelled = false;
  countdown = { state: IDLE, now: at(DAY_BEFORE) };
  mockUpdateTitle.mockResolvedValue(undefined);
  mockRefresh.mockResolvedValue(undefined);
});

afterEach(() => {
  Settings.now = originalNow;
});

describe("CoachingSessionTitle — fallback resolution", () => {
  it("shows the human title when set", () => {
    sessionTitle = Some("Quarterly planning");
    render(<CoachingSessionTitle />);
    expect(screen.getByText("Quarterly planning")).toBeInTheDocument();
  });

  it("falls back to the first topic (display order) ahead of the goal when unset", () => {
    topicBodies = ["Career direction", "Team conflict"];
    goalTitle = "Improve leadership";
    render(<CoachingSessionTitle />);
    expect(screen.getByText("Career direction")).toBeInTheDocument();
    expect(screen.queryByText("Improve leadership")).not.toBeInTheDocument();
  });

  it("falls back to the linked goal title when unset and no topics", () => {
    goalTitle = "Improve leadership";
    render(<CoachingSessionTitle />);
    expect(screen.getByText("Improve leadership")).toBeInTheDocument();
  });

  it("shows the 'Untitled' placeholder when unset and no topic/goal", () => {
    render(<CoachingSessionTitle />);
    expect(screen.getByText("Untitled")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a title" })).toBeInTheDocument();
  });

  it("sets a non-empty document.title for an untitled session", () => {
    render(<CoachingSessionTitle />);
    expect(document.title).toBe("Untitled");
  });

  it("sets document.title to the human title when set", () => {
    sessionTitle = Some("Quarterly planning");
    render(<CoachingSessionTitle />);
    expect(document.title).toBe("Quarterly planning");
  });
});

describe("CoachingSessionTitle — save wiring", () => {
  it("commits a new title as Some and refreshes", async () => {
    render(<CoachingSessionTitle />);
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
    render(<CoachingSessionTitle />);
    fireEvent.click(screen.getByRole("button", { name: /edit title/i }));
    const input = screen.getByRole("textbox", { name: /session title/i });
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(mockUpdateTitle).toHaveBeenCalledTimes(1));
    expect(mockUpdateTitle).toHaveBeenCalledWith("session-1", None);
  });

  it("shows an error toast when the save fails", async () => {
    mockUpdateTitle.mockRejectedValue(new Error("network down"));
    render(<CoachingSessionTitle />);
    fireEvent.click(screen.getByRole("button", { name: /add a title/i }));
    const input = screen.getByRole("textbox", { name: /session title/i });
    fireEvent.change(input, { target: { value: "New plan" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith("Couldn't save the title"));
    expect(mockUpdateTitle).toHaveBeenCalledTimes(1);
  });
});

describe("CoachingSessionTitle — person pill", () => {
  type Status = "connected" | "disconnected";
  const presence = (userId: string, status: Status) => ({
    userId,
    name: userId,
    relationshipRole: "coach",
    color: "#000",
    lastSeen: new Date(),
    status,
    isConnected: status === "connected",
  });
  const dot = () => document.querySelector("[data-presence-dot]");

  it.each([
    ["coach", "coach-1", "Alex Chen", "Jordan Smith"],
    ["coachee", "coachee-1", "Jordan Smith", "Alex Chen"],
  ])("shows only the other participant to the %s", (_, viewer, other, own) => {
    viewerId = viewer;
    render(<CoachingSessionTitle />);
    expect(screen.getByText(other)).toBeInTheDocument();
    expect(screen.queryByText(own)).not.toBeInTheDocument();
  });

  it("marks the other participant here now while they are connected", () => {
    presenceUsers.set("coachee-1", presence("coachee-1", "connected"));
    render(<CoachingSessionTitle />);
    expect(dot()).toHaveClass("bg-positive");
    expect(dot()).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("Alex Chen")).toHaveTextContent("Alex Chen, here now");
  });

  it.each([
    ["they are disconnected", () => presenceUsers.set("coachee-1", presence("coachee-1", "disconnected"))],
    ["they never opened the page", () => undefined],
    ["only the viewer is connected", () => presenceUsers.set("coach-1", presence("coach-1", "connected"))],
  ])("shows no dot when %s", (_, arrange) => {
    arrange();
    render(<CoachingSessionTitle />);
    expect(dot()).toBeNull();
    expect(screen.queryByText(/here now/)).toBeNull();
  });
});

describe("CoachingSessionTitle — state and time", () => {
  const middleDot = () => Array.from(document.querySelectorAll("span")).find((s) => s.textContent === "·");
  const show = (state: CountdownState, nowIso: string) => {
    countdown = { state, now: at(nowIso) };
    render(<CoachingSessionTitle />);
  };

  it("shows Live, minutes in, and the end time while running", () => {
    show({ kind: "running", minutesLeft: 27, elapsed: 0.4, minutesIn: 18 }, "2026-08-18T19:48:00");
    const timer = screen.getByRole("timer");
    expect(timer).toHaveTextContent("Live · 18 min in");
    expect(timer).toHaveAttribute("aria-live", "off");
    expect(timer).toHaveClass("text-brand", "font-medium", "tabular-nums");
    expect(timer.querySelector(".animate-live-pulse")).toHaveClass("motion-reduce:animate-none");
    expect(screen.getByText("Until 3:15 PM")).toHaveClass("tabular-nums");
    expect(middleDot()).toHaveClass("hidden", "md:inline");
    expect(middleDot()).toHaveAttribute("aria-hidden", "true");
  });

  it.each<[string, CountdownState, string, string, string, string]>([
    ["upcoming", { kind: "upcoming", minutes: 12 }, "2026-08-18T19:18:00", "Starts in 12 min", "text-brand", "Today at 2:30 PM"],
    ["over", { kind: "over", minutes: 6 }, "2026-08-18T20:21:00", "Live · 6 min over", "text-warning-text", "Until 3:15 PM"],
    [
      "ended",
      { kind: "endedEarly", minutes: 7, elapsed: 0.84, endedAt: at("2026-08-18T20:08:00") },
      "2026-08-18T20:10:00",
      "Ended",
      "text-ink-2",
      "Today at 2:30 PM",
    ],
  ])("labels %s", (_, state, nowIso, label, tone, time) => {
    show(state, nowIso);
    expect(screen.getByRole("timer")).toHaveTextContent(label);
    expect(screen.getByRole("timer")).toHaveClass(tone);
    expect(screen.getByText(time)).toBeInTheDocument();
  });

  it("says Ended with a middle dot and the start after the end", () => {
    show(IDLE, "2026-08-18T21:00:00");
    expect(screen.getByRole("timer")).toHaveTextContent("Ended");
    expect(screen.getByRole("timer")).toHaveClass("text-ink-2");
    expect(screen.getByRole("timer").querySelector(".animate-live-pulse")).toBeNull();
    expect(middleDot()).toBeDefined();
    expect(screen.getByText("Today at 2:30 PM")).toBeInTheDocument();
  });

  it("names the start on the line and summarizes the session in the info once held", () => {
    show({ kind: "held", endedAt: at("2026-08-18T20:27:00") }, "2026-08-18T21:00:00");
    expect(screen.getByRole("timer")).toHaveTextContent("Ended");
    expect(screen.getByText("Today at 2:30 PM")).toBeInTheDocument();
    expect(screen.queryByText(/ to /)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "About Session time" }));
    expect(
      screen.getByText(
        "This session was held on Tuesday, Aug 18, 2:30 to 3:15 PM. It was set for 45 minutes and ended 12 minutes over."
      )
    ).toBeInTheDocument();
  });

  it("has no label and no middle dot long before the start", () => {
    show(IDLE, DAY_BEFORE);
    expect(screen.queryByRole("timer")).toBeNull();
    expect(middleDot()).toBeUndefined();
    expect(screen.getByText("Tomorrow at 2:30 PM")).toBeInTheDocument();
  });

  it("says Cancelled for a cancelled session", () => {
    cancelled = true;
    show(IDLE, DAY_BEFORE);
    expect(screen.getByRole("timer")).toHaveTextContent("Cancelled");
    expect(screen.getByText("Tomorrow at 2:30 PM")).toBeInTheDocument();
  });

  it("stacks pill and label above time and (i) below md", () => {
    show({ kind: "upcoming", minutes: 12 }, "2026-08-18T19:18:00");
    const line = screen.getByRole("timer").parentElement!.parentElement!;
    expect(line).toHaveClass("flex-col", "md:flex-row");
    expect(line.children).toHaveLength(2);
    expect(line.children[1]).toHaveTextContent("Today at 2:30 PM");
  });

  it("reads the times in the display zone", () => {
    displayZone = "Europe/Lisbon";
    render(<CoachingSessionTitle />);
    expect(screen.getByText("Tomorrow at 8:30 PM")).toBeInTheDocument();
  });
});

describe("CoachingSessionTitle — session time info", () => {
  const INFO = "Tuesday, Aug 18, 2:30 to 3:15 PM, 45 minutes.";
  const ZONE_NOTE = "Times are shown in Chicago time.";
  const openInfo = () => fireEvent.click(screen.getByRole("button", { name: "About Session time" }));

  it("explains the session time on click", () => {
    render(<CoachingSessionTitle />);
    expect(screen.queryByText(INFO)).toBeNull();
    openInfo();
    const info = screen.getByText(INFO);
    const note = screen.getByText(ZONE_NOTE);
    expect(info.tagName).toBe("P");
    expect(note.tagName).toBe("P");
    expect(note).not.toBe(info);
    expect(info.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("dialog")).toHaveClass("w-72");
  });

  it("holds the zone chip while the viewer is away", () => {
    zonesDiffer = true;
    render(<CoachingSessionTitle />);
    expect(screen.queryByRole("button", { name: /Time zone/ })).toBeNull();
    openInfo();
    expect(screen.getByRole("dialog")).toContainElement(screen.getByRole("button", { name: /Time zone/ }));
  });

  it("has no zone chip while the zones match", () => {
    render(<CoachingSessionTitle />);
    openInfo();
    expect(screen.queryByRole("button", { name: /Time zone/ })).toBeNull();
  });

  it("has no time and no (i) without a usable date", () => {
    sessionDate = "";
    render(<CoachingSessionTitle />);
    expect(screen.queryByRole("button", { name: "About Session time" })).toBeNull();
    expect(screen.queryByText(/2:30 PM/)).toBeNull();
  });
});

describe("CoachingSessionTitle — loading", () => {
  it.each([
    ["the session", () => (sessionLoaded = false)],
    ["the relationship", () => (relationshipLoaded = false)],
    ["the relationship, while the hook serves its default", () => {
      relationshipStandIn = Some(defaultCoachingRelationshipWithUserNames());
    }],
    ["the session's relationship, while another one shows", () => {
      relationshipStandIn = Some({ ...defaultCoachingRelationshipWithUserNames(), id: "rel-other" });
    }],
  ])("reserves the header's space until %s loads", (_, arrange) => {
    arrange();
    const { container } = render(<CoachingSessionTitle />);
    const placeholder = container.querySelector("[data-session-header-placeholder]");
    expect(placeholder).toHaveAttribute("aria-hidden", "true");
    expect(placeholder).toHaveTextContent("");
    expect(placeholder?.lastElementChild).toHaveClass("min-h-14", "md:min-h-7");
    expect(screen.queryByText(/Jordan Smith|Alex Chen|2:30 PM/)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
