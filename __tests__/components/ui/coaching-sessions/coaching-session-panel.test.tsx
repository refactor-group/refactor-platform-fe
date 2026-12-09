import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, it, expect, vi, beforeEach } from "vitest"
import { CoachingSessionPanel } from "@/components/ui/coaching-sessions/coaching-session-panel"
import { TooltipProvider } from "@/components/ui/tooltip"
import { PanelSection } from "@/components/ui/coaching-sessions/coaching-session-panel-selector"
import { createMockGoal, createMockAgreement, mockParticipants } from "../../../test-utils"
import { ItemStatus } from "@/types/general"
import { GoalProgress } from "@/types/goal-progress"
import { Some, None } from "@/types/option"
import { LockExtent } from "@/types/after-session-lock"
import { DateTime } from "ts-luxon"

// Mock matchMedia to simulate desktop viewport (md+ breakpoint)
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: query === "(min-width: 768px)",
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

// Mock goal API hooks
const mockRefreshSession = vi.fn()
const mockRefreshAll = vi.fn()
const mockCreateGoal = vi.fn()
const mockUpdateGoal = vi.fn()

vi.mock("@/lib/api/goals", () => ({
  useGoalsBySession: vi.fn(),
  useGoalList: vi.fn(),
  useGoal: vi.fn(() => ({
    goal: undefined,
    isLoading: false,
    isError: false,
    refresh: vi.fn(),
  })),
  useGoalMutation: vi.fn(() => ({
    create: mockCreateGoal,
    update: mockUpdateGoal,
    delete: vi.fn(),
    createNested: vi.fn(),
    deleteNested: vi.fn(),
  })),
  GoalApi: {
    linkToSession: vi.fn(),
    unlinkFromSession: vi.fn(),
  },
}))

// Mock agreement API hooks
const mockRefreshAgreements = vi.fn()
const mockCreateAgreement = vi.fn()
const mockUpdateAgreement = vi.fn()
const mockDeleteAgreement = vi.fn()

vi.mock("@/lib/api/agreements", () => ({
  useAgreementList: vi.fn(),
  useAgreementMutation: vi.fn(() => ({
    create: mockCreateAgreement,
    update: mockUpdateAgreement,
    delete: mockDeleteAgreement,
    isLoading: false,
    error: null,
  })),
}))

vi.mock("@/lib/api/coaching-session-views", () => ({
  CoachingSessionViewApi: {
    markViewed: vi
      .fn()
      .mockResolvedValue({ previousLastViewedAt: { some: false }, lastViewedAt: null }),
  },
}));

const mockRefreshCoachingSessions = vi.fn()
vi.mock("@/lib/hooks/use-sse-cache-invalidation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-sse-cache-invalidation")>()),
  useRefreshCoachingSessions: () => mockRefreshCoachingSessions,
}))

vi.mock("@/lib/api/goal-progress", () => ({
  useRevalidateGoalProgress: () => vi.fn(),
  useGoalProgress: vi.fn(() => ({
    progressMetrics: {
      actions_completed: 3,
      actions_total: 8,
      linked_coaching_session_count: 2,
      progress: GoalProgress.SolidMomentum,
      last_coaching_session_date: None,
      next_action_due: None,
    },
    isLoading: false,
    isError: false,
    refresh: vi.fn(),
  })),
}))

vi.mock("@/components/ui/coaching-sessions/editor-cache-context", () => ({
  useEditorCache: () => ({
    insertTextIntoNotes: vi.fn(() => true),
    registerEditor: vi.fn(),
    presenceState: { users: new Map(), currentUser: null, isLoading: false },
  }),
}));

// Mock auth store
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: vi.fn((selector: (state: any) => any) =>
    selector({ userId: "user-1" })
  ),
}))

// Mock coaching session/relationship hooks (used internally by panel for action data)
vi.mock("@/lib/hooks/use-current-coaching-session", () => ({
  useCurrentCoachingSession: vi.fn(() => ({
    currentCoachingSessionId: "session-1",
    currentCoachingSession: { id: "session-1", date: "2026-03-28T10:00:00.000Z", coaching_relationship_id: "rel-1" },
    isError: false,
    isLoading: false,
    refresh: vi.fn(),
  })),
}))

vi.mock("@/lib/hooks/use-current-coaching-relationship", () => ({
  useCurrentCoachingRelationship: vi.fn(() => ({
    currentCoachingRelationshipId: "rel-1",
    currentCoachingRelationship: {
      id: "rel-1",
      coach_id: "coach-1",
      coachee_id: "coachee-1",
      organization_id: "org-1",
      participants: mockParticipants("coach-1", "coachee-1", RelationshipKind.Coaching),
    },
    isLoading: false,
    isError: false,
    setCurrentCoachingRelationshipId: vi.fn(),
    refresh: vi.fn(),
  })),
}))

// Mock action hooks
vi.mock("@/lib/api/actions", () => ({
  useRefreshActionLists: () => vi.fn(),
  useActionMutation: vi.fn(() => ({
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    isLoading: false,
    error: null,
  })),
}))

vi.mock("@/lib/api/user-actions", () => ({
  useUserActionsList: vi.fn(() => ({
    actions: [],
    isLoading: false,
    isError: false,
    refresh: vi.fn(),
  })),
}))

vi.mock("@/lib/api/coaching-sessions", () => ({
  useCoachingSessionList: vi.fn(() => ({
    coachingSessions: [],
    isLoading: false,
    isError: false,
    refresh: vi.fn(),
  })),
}))

vi.mock("@/site.config", () => ({
  siteConfig: {
    locale: "en-US",
    env: {
      backendServiceURL: "http://localhost:3000",
    },
  },
}))

const { mockSonnerToast } = vi.hoisted(() => {
  const mockSonnerToast = vi.fn()
  return { mockSonnerToast }
})
vi.mock("@/lib/toast", () => ({
  toast: Object.assign(mockSonnerToast, {
    error: vi.fn(),
  }),
}))

// Import after mocks
import { useGoalsBySession, useGoalList, GoalApi } from "@/lib/api/goals"
import { useAgreementList } from "@/lib/api/agreements"
import { toast as sonnerToast } from "@/lib/toast"
import { err } from "neverthrow"
import { RelationshipKind } from "@/types/coaching-relationship";

const goal1 = createMockGoal({
  id: "goal-1",
  title: "Improve technical leadership",
  status: ItemStatus.InProgress,
})

const agreement1 = createMockAgreement({
  id: "agreement-1",
  body: "Weekly check-in every Tuesday",
  created_at: DateTime.fromISO("2026-03-15T10:00:00.000Z"),
})

const agreement2 = createMockAgreement({
  id: "agreement-2",
  body: "Share notes within 24 hours",
  created_at: DateTime.fromISO("2026-03-16T10:00:00.000Z"),
})

function setupMocks({
  sessionGoals = [goal1],
  allGoals = [goal1],
  agreements = [agreement1, agreement2],
}: {
  sessionGoals?: ReturnType<typeof createMockGoal>[]
  allGoals?: ReturnType<typeof createMockGoal>[]
  agreements?: ReturnType<typeof createMockAgreement>[]
} = {}) {
  vi.mocked(useGoalsBySession).mockReturnValue({
    goals: sessionGoals,
    isLoading: false,
    isError: false,
    refresh: mockRefreshSession,
  })

  vi.mocked(useGoalList).mockReturnValue({
    goals: allGoals,
    isLoading: false,
    isError: false,
    refresh: mockRefreshAll,
  })

  vi.mocked(useAgreementList).mockReturnValue({
    agreements,
    isLoading: false,
    isError: false,
    refresh: mockRefreshAgreements,
  })
}

describe("CoachingSessionPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("shows goal content when the Goals section is active", () => {
    setupMocks()
    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
        defaultSection={PanelSection.Goals}
      />
    )

    // Goal title should be visible
    const titles = screen.getAllByText("Improve technical leadership")
    expect(titles.length).toBeGreaterThanOrEqual(1)
  })

  it("refreshes the coaching session caches once the session is marked viewed", async () => {
    setupMocks()
    render(<CoachingSessionPanel coachingSessionId="session-1" coachingRelationshipId="rel-1" />)
    await waitFor(() => expect(mockRefreshCoachingSessions).toHaveBeenCalledTimes(1))
  })

  it("defaults to the Topics section", () => {
    setupMocks()
    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
      />
    )

    // Topics is the default section: its selector label is shown and the
    // Goals-only goal content is not rendered.
    expect(screen.getAllByText("Topics").length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText("Improve technical leadership")).not.toBeInTheDocument()
  })

  it("follows a new default section after mount, as in-app navigation changes the URL", () => {
    setupMocks()
    const { rerender } = render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
        defaultSection={PanelSection.Topics}
      />
    )
    expect(screen.queryByText("Improve technical leadership")).not.toBeInTheDocument()

    rerender(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
        defaultSection={PanelSection.Goals}
      />
    )
    expect(screen.getAllByText("Improve technical leadership").length).toBeGreaterThanOrEqual(1)
  })

  it("renders the section selector dropdown", () => {
    setupMocks()
    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
      />
    )

    // The combobox trigger for the section selector should exist
    const selectors = screen.getAllByRole("combobox")
    expect(selectors.length).toBeGreaterThanOrEqual(1)
  })

  it("shows goal count in the selector when goals are linked", () => {
    setupMocks()
    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
        defaultSection={PanelSection.Goals}
      />
    )

    // Name and count are rendered as separate elements
    expect(screen.getAllByText("Goals").length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText("1/3").length).toBeGreaterThanOrEqual(1)
  })

  it("calls useAgreementList with the coaching session ID", () => {
    setupMocks()
    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
      />
    )

    expect(useAgreementList).toHaveBeenCalledWith("session-1")
  })

  it("shows 'Add' button when goals section is active", () => {
    setupMocks()
    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
        defaultSection={PanelSection.Goals}
      />
    )

    const addButtons = screen.getAllByRole("button", { name: /^add$/i })
    expect(addButtons.length).toBeGreaterThanOrEqual(1)
  })

  it("keeps the Goals add button when sections are locked after session", () => {
    setupMocks()
    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
        defaultSection={PanelSection.Goals}
        afterSessionLock={{ sections: LockExtent.Both, newTopic: LockExtent.None }}
      />
    )

    expect(screen.getAllByRole("button", { name: /^add$/i }).length).toBeGreaterThanOrEqual(1)
  })

  it("keeps the Actions add button when sections are locked after session", () => {
    setupMocks()
    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
        defaultSection={PanelSection.Actions}
        afterSessionLock={{ sections: LockExtent.Both, newTopic: LockExtent.None }}
      />
    )

    expect(screen.getAllByRole("button", { name: /^add$/i }).length).toBeGreaterThanOrEqual(1)
  })

  it("hides the Agreements add button when sections are locked after session", () => {
    setupMocks()
    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
        defaultSection={PanelSection.Agreements}
        afterSessionLock={{ sections: LockExtent.Both, newTopic: LockExtent.None }}
      />
    )

    expect(screen.queryByRole("button", { name: /^add$/i })).not.toBeInTheDocument()
  })

  it("shows undo toast when deleting an agreement", async () => {
    const user = userEvent.setup()
    mockDeleteAgreement.mockResolvedValue(agreement1)
    setupMocks()

    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
        defaultSection={PanelSection.Agreements}
      />
    )

    // Flip the agreement card to reveal back-face actions (first match = desktop)
    const infoButtons = screen.getAllByRole("button", { name: /agreement options/i })
    await user.click(infoButtons[0])

    // Click Delete on the back face
    const deleteButton = screen.getAllByRole("button", { name: /delete/i })[0]
    await user.click(deleteButton)

    // Should show undo toast via sonner
    await waitFor(() => {
      expect(mockSonnerToast).toHaveBeenCalledWith(
        expect.stringContaining("deleted"),
        expect.objectContaining({
          action: expect.objectContaining({ label: "Undo" }),
        })
      )
    })
  })

  // One mechanism, three entities — a NoteSelection for section X opens X's
  // add-form prefilled with the text in its primary field (body for Actions /
  // Agreements, title for Goals). Asserts observable form state, not the
  // internal target registry.
  const prefillCases = [
    { section: PanelSection.Actions, text: "Follow up on hiring plan" },
    { section: PanelSection.Agreements, text: "Weekly retro every Friday" },
    { section: PanelSection.Goals, text: "Ship the onboarding revamp" },
  ] as const

  it.each(prefillCases)(
    "opens the $section add-form prefilled with a notes selection",
    async ({ section, text }) => {
      setupMocks()
      render(
        <TooltipProvider>
          <CoachingSessionPanel
            coachingSessionId="session-1"
            coachingRelationshipId="rel-1"
            noteSelection={Some({ section, text, nonce: 1 })}
          />
        </TooltipProvider>
      )

      await waitFor(() => {
        const values = screen
          .getAllByRole("textbox")
          .map((el) => (el as HTMLInputElement | HTMLTextAreaElement).value)
        expect(values).toContain(text)
      })
    }
  )

  // Body-prefilled entities (Actions, Agreements) reuse the same card with a
  // persistent add-state, so the prefill must be cleared on close or a fresh
  // "Add" would re-show it.
  it.each([
    { section: PanelSection.Actions, text: "Prefilled action" },
    { section: PanelSection.Agreements, text: "Prefilled agreement" },
  ] as const)(
    "starts a fresh $section Add blank after a prefilled form is closed",
    async ({ section, text }) => {
      const user = userEvent.setup()
      setupMocks()
      render(
        <TooltipProvider>
          <CoachingSessionPanel
            coachingSessionId="session-1"
            coachingRelationshipId="rel-1"
            noteSelection={Some({ section, text, nonce: 1 })}
          />
        </TooltipProvider>
      )

      await waitFor(() => {
        const values = screen
          .getAllByRole("textbox")
          .map((el) => (el as HTMLTextAreaElement).value)
        expect(values).toContain(text)
      })

      // Close the prefilled form, then re-open via Add. The prefill must have been
      // cleared, and the still-present noteSelection (same nonce) must NOT
      // re-prefill it.
      await user.click(screen.getAllByRole("button", { name: /cancel/i })[0])
      await user.click(screen.getAllByRole("button", { name: /^add$/i })[0])

      await waitFor(() => {
        const values = screen
          .getAllByRole("textbox")
          .map((el) => (el as HTMLTextAreaElement).value)
        expect(values).not.toContain(text)
      })
    }
  )

  it("undo restores the deleted agreement", async () => {
    const user = userEvent.setup()
    mockDeleteAgreement.mockResolvedValue(agreement1)
    mockCreateAgreement.mockResolvedValue(agreement1)
    setupMocks()

    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
        defaultSection={PanelSection.Agreements}
      />
    )

    // Flip and delete (first match = desktop)
    await user.click(screen.getAllByRole("button", { name: /agreement options/i })[0])
    await user.click(screen.getAllByRole("button", { name: /delete/i })[0])

    // Extract and invoke the undo callback
    await waitFor(() => {
      expect(mockSonnerToast).toHaveBeenCalled()
    })
    const toastCall = mockSonnerToast.mock.calls[mockSonnerToast.mock.calls.length - 1]
    const undoAction = toastCall[1].action
    await undoAction.onClick()

    // Should re-create the agreement
    expect(mockCreateAgreement).toHaveBeenCalledWith(agreement1)
  })

  it("shows a Sonner error toast when deleting an agreement fails", async () => {
    const user = userEvent.setup()
    mockDeleteAgreement.mockRejectedValueOnce(new Error("boom"))
    setupMocks()

    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
        defaultSection={PanelSection.Agreements}
      />
    )

    await user.click(screen.getAllByRole("button", { name: /agreement options/i })[0])
    await user.click(screen.getAllByRole("button", { name: /delete/i })[0])

    await waitFor(() => {
      expect(sonnerToast.error).toHaveBeenCalledWith("Couldn't delete the agreement")
    })
  })

  it("shows a Sonner error toast when removing a goal from the session fails", async () => {
    const user = userEvent.setup()
    vi.mocked(GoalApi.unlinkFromSession).mockResolvedValueOnce(err(new Error("unlink failed")) as never)
    setupMocks()

    render(
      <CoachingSessionPanel
        coachingSessionId="session-1"
        coachingRelationshipId="rel-1"
        defaultSection={PanelSection.Goals}
      />
    )

    await user.click(screen.getAllByRole("button", { name: /goal options for/i })[0])
    await user.click(screen.getAllByRole("button", { name: /^remove$/i })[0])

    await waitFor(() => {
      expect(sonnerToast.error).toHaveBeenCalledWith("Couldn't remove the goal")
    })
  })
})
