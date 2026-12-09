import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { GoalsOverviewCard } from "@/components/ui/dashboard/goals-overview-card";
import { BriefingCard, BriefingCardTone } from "@/components/ui/dashboard/briefing-card";
import { AssigneeScope } from "@/types/assigned-actions";
import { GoalProgress } from "@/types/goal-progress";
import type { GoalWithProgress } from "@/types/goal-progress";
import { ItemStatus } from "@/types/general";
import { EntityApiError } from "@/types/entity-api-error";
import { Some, None } from "@/types/option";
import { DateTime } from "ts-luxon";

// A real EntityApiError carrying the given status, so the card's real
// isForbiddenError (instanceof + status) narrows correctly.
function apiError(status: number): EntityApiError {
  const axiosLike = Object.assign(new Error("Request failed"), {
    isAxiosError: true,
    response: { status, statusText: "Error", data: {} },
  });
  return new EntityApiError("GET", "/api/goal_progress", axiosLike);
}

// ── Hook mocks ─────────────────────────────────────────────────────────
const mockUseGoalProgressList = vi.fn();
vi.mock("@/lib/api/goal-progress", () => ({
  useRevalidateGoalProgress: () => vi.fn(),
  useGoalProgressList: (...args: unknown[]) => mockUseGoalProgressList(...args),
}));

const mockUseNextSession = vi.fn();
vi.mock("@/lib/hooks/use-next-session", () => ({
  useNextSession: () => mockUseNextSession(),
}));

const mockUseCurrentOrganization = vi.fn();
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => mockUseCurrentOrganization(),
}));

const mockAuthStore = vi.fn();
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector(mockAuthStore()),
}));

// Session utilities are pure; we mock them to isolate the card's behavior
// (their own tests cover participant-info resolution).
const mockGetSessionParticipantInfo = vi.fn();
vi.mock("@/lib/utils/session", () => ({
  getSessionParticipantInfo: (...args: unknown[]) =>
    mockGetSessionParticipantInfo(...args),
}));

// ── Fixtures ───────────────────────────────────────────────────────────
function nextSession(session: unknown, isLoading = false) {
  return {
    session: session ? Some(session) : None,
    isLoading,
    isError: false,
    refresh: vi.fn(),
    now: DateTime.fromISO("2026-11-19T12:00:00", { zone: "America/Chicago" }),
  };
}

function makeGoalWithProgress(
  overrides: Partial<GoalWithProgress> = {}
): GoalWithProgress {
  return {
    goal_id: `goal-${Math.random().toString(36).slice(2)}`,
    coaching_relationship_id: "rel-1",
    title: "Test goal",
    body: "Test body",
    status: ItemStatus.InProgress,
    status_changed_at: Some("2026-02-01T00:00:00Z"),
    target_date: null,
    created_at: "2026-01-15T00:00:00Z",
    updated_at: "2026-02-20T00:00:00Z",
    progress_metrics: {
      actions_completed: 3,
      actions_total: 5,
      linked_coaching_session_count: 2,
      progress: GoalProgress.SolidMomentum,
      last_coaching_session_date: Some("2026-02-20"),
      next_action_due: None,
    },
    ...overrides,
  };
}

/** A minimal upcoming session shape — only the fields the card reads directly. */
function makeUpcomingSession() {
  return {
    id: "sess-1",
    coaching_relationship_id: "rel-1",
    organization: { id: "org-1" },
  };
}

/**
 * Default: a logged-in user who is the COACH in an upcoming session whose
 * coachee is "Alex Chen". The card trusts the server's response — tests mock
 * whatever goals the server would return for
 * `?coaching_session_id=sess-1&assignee=coachee`.
 */
function setupDefault() {
  const session = makeUpcomingSession();
  mockAuthStore.mockReturnValue({ userId: "user-1" });
  mockUseNextSession.mockReturnValue(nextSession(session));
  mockGetSessionParticipantInfo.mockReturnValue({
    participantName: "Alex Chen",
    firstName: "Alex",
    lastName: "Chen",
    userRole: "coach",
    isCoach: true,
    isMissing: false,
  });
}

describe("GoalsOverviewCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseCurrentOrganization.mockReturnValue({ currentOrganizationId: "org-1" });
  });

  it("renders a static loading skeleton in the briefing shell while today's sessions are loading", () => {
    mockAuthStore.mockReturnValue({ userId: "user-1" });
    mockUseNextSession.mockReturnValue(nextSession(undefined, true));
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: [],
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    const card = screen.getByTestId("goals-overview-card");
    expect(card).toHaveClass("min-h-[420px]");
    expect(card.querySelector(".animate-pulse")).not.toBeInTheDocument();
    expect(card.querySelectorAll(".bg-fill").length).toBeGreaterThan(0);
  });

  it("renders the empty state with role-neutral copy when there is no upcoming session", () => {
    // Without an upcoming session there's no relationship to derive a role
    // from, so the copy must be role-neutral — never "your coachee's" (wrong
    // for users who are never a coach) and never "your" (wrong for users who
    // are only coaches).
    mockAuthStore.mockReturnValue({ userId: "user-1" });
    mockUseNextSession.mockReturnValue(nextSession(undefined));
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: [],
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    expect(screen.getByText("No active goals to show")).toBeInTheDocument();
    expect(
      screen.getByText(
        "When you have an upcoming session, active goals will appear here."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/coachee['’]s/i)).not.toBeInTheDocument();
  });

  it("shows an error with Try again when the week request fails", async () => {
    const refresh = vi.fn();
    mockAuthStore.mockReturnValue({ userId: "user-1" });
    mockUseNextSession.mockReturnValue({ ...nextSession(undefined), isError: true, refresh });
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: [],
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    expect(screen.getByText("Couldn't load your goals")).toBeInTheDocument();
    expect(screen.queryByText("No active goals to show")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("renders an inline error message when goal_progress fails", async () => {
    setupDefault();
    const refresh = vi.fn();
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: [],
      isLoading: false,
      isError: new Error("fetch failed"),
      refresh,
    });

    render(<GoalsOverviewCard />);
    expect(screen.getByText("Couldn't load your goals")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/please refresh/i)).not.toBeInTheDocument();
  });

  it("renders the permission-denied message when goal_progress returns 403", () => {
    setupDefault();
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: [],
      isLoading: false,
      isError: apiError(403),
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    expect(
      screen.getByText("You don't have permission to do that")
    ).toBeInTheDocument();
    // The generic fetch-failure copy must not also appear.
    expect(
      screen.queryByText(/couldn[’']t load active goals/i)
    ).not.toBeInTheDocument();
  });

  it("offers no Try again when goal_progress returns 403", () => {
    setupDefault();
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: [],
      isLoading: false,
      isError: apiError(403),
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    expect(
      screen.queryByRole("button", { name: "Try again" })
    ).not.toBeInTheDocument();
  });

  it("renders the coachee name and the goal count when the user is the coach", () => {
    // Card trusts the server's filtered+scoped response — whatever goals it
    // gets back are the goals it renders.
    const goals = [
      makeGoalWithProgress({ goal_id: "g1", title: "Goal A" }),
      makeGoalWithProgress({ goal_id: "g2", title: "Goal B" }),
    ];
    setupDefault();
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: goals,
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    expect(screen.getByText("Alex Chen’s active goals")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("Goal A")).toBeInTheDocument();
    expect(screen.getByText("Goal B")).toBeInTheDocument();
  });

  it("uses the Your tasks cards' Standard shell, shadow included", () => {
    setupDefault();
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: [makeGoalWithProgress({ goal_id: "g1", title: "Goal A" })],
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(
      <>
        <GoalsOverviewCard />
        <BriefingCard tone={BriefingCardTone.Standard} testId="standard-card">
          {null}
        </BriefingCard>
      </>
    );
    const goals = screen.getByTestId("goals-overview-card");
    expect(goals).not.toHaveClass("shadow-none");
    expect(goals.className).toBe(screen.getByTestId("standard-card").className);
  });

  it("renders 'Your active goals' when the user is the coachee in the upcoming session", () => {
    // The server already returned coachee-scoped goals — i.e., the user's own
    // goals — so the heading should refer to the user themself, not the coach.
    const goals = [makeGoalWithProgress({ goal_id: "g1", title: "Goal A" })];
    setupDefault();
    mockGetSessionParticipantInfo.mockReturnValue({
      participantName: "Bob Coach",
      firstName: "Bob",
      lastName: "Coach",
      userRole: "coachee",
      isCoach: false,
      isMissing: false,
    });
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: goals,
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    expect(screen.getByText("Your active goals")).toBeInTheDocument();
    // The coach's name must NOT appear in the heading even though
    // getSessionParticipantInfo returns it as the "other participant".
    expect(
      screen.queryByText("Bob Coach’s active goals")
    ).not.toBeInTheDocument();
  });

  it("shows 'No active goals' when the server returns an empty list", () => {
    // Session has no linked goals (or none match the assignee scope) → server
    // returns []. Card shows the inline empty-state copy.
    setupDefault();
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: [],
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    expect(screen.getByText("No active goals")).toBeInTheDocument();
  });

  it("computes aggregate percentage across the returned goals", () => {
    const goals = [
      makeGoalWithProgress({
        goal_id: "g1",
        progress_metrics: {
          actions_completed: 6,
          actions_total: 8,
          linked_coaching_session_count: 3,
          progress: GoalProgress.SolidMomentum,
          last_coaching_session_date: None,
          next_action_due: None,
        },
      }),
      makeGoalWithProgress({
        goal_id: "g2",
        progress_metrics: {
          actions_completed: 2,
          actions_total: 6,
          linked_coaching_session_count: 1,
          progress: GoalProgress.SolidMomentum,
          last_coaching_session_date: None,
          next_action_due: None,
        },
      }),
    ];
    setupDefault();
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: goals,
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    // (6+2)/(8+6) = 8/14 = 57%
    expect(screen.getByText("57%")).toBeInTheDocument();
  });

  it("shows worst health signal across returned goals", () => {
    const goals = [
      makeGoalWithProgress({
        goal_id: "g1",
        progress_metrics: {
          actions_completed: 6,
          actions_total: 8,
          linked_coaching_session_count: 3,
          progress: GoalProgress.SolidMomentum,
          last_coaching_session_date: None,
          next_action_due: None,
        },
      }),
      makeGoalWithProgress({
        goal_id: "g2",
        progress_metrics: {
          actions_completed: 1,
          actions_total: 6,
          linked_coaching_session_count: 1,
          progress: GoalProgress.NeedsAttention,
          last_coaching_session_date: None,
          next_action_due: None,
        },
      }),
    ];
    setupDefault();
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: goals,
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    expect(screen.getByText("Needs attention")).toBeInTheDocument();
  });

  it("toggles collapsible content when header is clicked", async () => {
    const user = userEvent.setup();
    const goals = [makeGoalWithProgress({ goal_id: "g1", title: "My goal" })];
    setupDefault();
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: goals,
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);

    expect(screen.getByText("My goal")).toBeVisible();

    const trigger = screen.getByRole("button", { name: /active goals/i });
    await user.click(trigger);

    expect(trigger).toHaveAttribute("data-state", "closed");
  });

  it("does not render a 'View all goals' link (deferred until Goals page lands)", () => {
    const goals = [makeGoalWithProgress({ goal_id: "g1" })];
    setupDefault();
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: goals,
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    expect(
      screen.queryByRole("button", { name: /view all goals/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /view all goals/i })
    ).not.toBeInTheDocument();
  });

  it("asks the server for session-linked + coachee-scoped progress metrics", () => {
    setupDefault();
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: [],
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    // Server filters + scopes in one round trip — no client-side intersect
    // or count override needed. Card passes the upcoming session's id and
    // AssigneeScope.Coachee (RelationshipGoalProgress v4).
    expect(mockUseGoalProgressList).toHaveBeenCalledWith(
      Some("org-1"),
      Some("rel-1"),
      {
        coaching_session_id: "sess-1",
        assignee: AssigneeScope.Coachee,
      }
    );
  });

  it("hides the health signal when the server returns an empty list", () => {
    // aggregateProgress([]) defaults to SolidMomentum; without the
    // length-guard a misleading "Solid momentum" badge would flash next to
    // the count of 0.
    setupDefault();
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: [],
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    expect(screen.queryByText("Solid momentum")).not.toBeInTheDocument();
    expect(screen.queryByText("Needs attention")).not.toBeInTheDocument();
    expect(screen.queryByText(/refocus/i)).not.toBeInTheDocument();
  });

  it("passes None Options to the hook when the upcoming session has no organization/relationship", () => {
    // Partially-hydrated enriched session (no `organization` on the include
    // or a race where the data hasn't landed). The card should pass None so
    // the hook skips the fetch rather than blowing up.
    mockAuthStore.mockReturnValue({ userId: "user-1" });
    const partial = { id: "sess-1" }; // no organization, no coaching_relationship_id
    mockUseNextSession.mockReturnValue(nextSession(partial));
    mockUseCurrentOrganization.mockReturnValue({ currentOrganizationId: null });
    mockGetSessionParticipantInfo.mockReturnValue({
      participantName: "Alex Chen",
      firstName: "Alex",
      lastName: "Chen",
      userRole: "coach",
      isCoach: true,
      isMissing: false,
    });
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: [],
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    expect(mockUseGoalProgressList).toHaveBeenCalledWith(None, None, {
      coaching_session_id: "sess-1",
      assignee: AssigneeScope.Coachee,
    });
  });

  it("scopes goal progress to the current organization, not the session's", () => {
    setupDefault();
    const { organization: _, ...withoutOrganization } = makeUpcomingSession();
    mockUseNextSession.mockReturnValue(nextSession(withoutOrganization));
    mockUseCurrentOrganization.mockReturnValue({ currentOrganizationId: "org-42" });
    mockUseGoalProgressList.mockReturnValue({
      goalsWithProgress: [],
      isLoading: false,
      isError: undefined,
      refresh: vi.fn(),
    });

    render(<GoalsOverviewCard />);
    expect(mockUseGoalProgressList).toHaveBeenCalledWith(
      Some("org-42"),
      Some("rel-1"),
      expect.anything()
    );
  });
});
