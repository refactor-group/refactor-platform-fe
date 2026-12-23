import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useRouter, useParams, useSearchParams, usePathname } from 'next/navigation'
import CoachingSessionsPage from '@/app/coaching-sessions/[id]/page'
import { TestProviders } from '@/test-utils/providers'
import { useCurrentCoachingSession } from '@/lib/hooks/use-current-coaching-session'
import { useCurrentCoachingRelationship } from '@/lib/hooks/use-current-coaching-relationship'
import { useCurrentRelationshipRole } from '@/lib/hooks/use-current-relationship-role'
import { createMockCoachingSession } from '../../factories/coaching-session.factory'
import { None, Some, type Option } from '@/types/option'
import { RelationshipRole } from '@/types/relationship-role'
import { EntityApiError } from '@/types/entity-api-error'

// Mock Next.js navigation hooks
vi.mock('next/navigation', () => ({
  useRouter: vi.fn(),
  useParams: vi.fn(),
  useSearchParams: vi.fn(),
  usePathname: vi.fn(),
}))

// Mock the coaching session hooks
vi.mock('@/lib/hooks/use-current-coaching-session')
vi.mock('@/lib/hooks/use-current-coaching-relationship')
vi.mock('@/lib/hooks/use-current-relationship-role')

const zones = vi.hoisted(() => ({ display: 'America/Chicago', profile: 'America/Chicago' }))
vi.mock('@/lib/hooks/use-user-timezone', () => ({
  useUserTimezone: () => zones.display,
  useProfileTimezone: () => zones.profile,
}))

// Mock auth store
vi.mock('@/lib/providers/auth-store-provider', () => ({
  useAuthStore: vi.fn(() => ({
    userId: 'user-123',
    isLoggedIn: true,
  })),
  AuthStoreProvider: ({ children }: { children: React.ReactNode }) => children,
}))

// Header control stand-ins: disabled until the page hands them the loaded session.
vi.mock('@/components/ui/coaching-sessions/join-meeting-button', () => ({
  JoinMeetingButton: ({
    session,
    controlsRecording,
    viewerRole,
  }: {
    session: Option<unknown>
    controlsRecording: boolean
    viewerRole: Option<string>
  }) => (
    <button
      disabled={session.none}
      data-testid="join-meeting-button"
      data-controls-recording={controlsRecording}
      data-viewer-role={viewerRole.some ? viewerRole.val : 'unknown'}
    >
      Join
    </button>
  ),
}))
vi.mock('@/components/ui/coaching-sessions/session-header-menu', () => ({
  SessionHeaderMenu: ({ loaded }: { loaded: Option<unknown> }) => (
    <button disabled={loaded.none} data-testid="session-header-menu">More for this session</button>
  ),
}))

// Page-level toast hook is mounted but not under test here.
vi.mock('@/lib/hooks/use-transcription-toasts', () => ({
  useTranscriptionToasts: () => undefined,
}))

// Page reads recording/transcription status for the header indicator.
// Default to no live state; individual tests can override if needed.
vi.mock('@/lib/api/meeting-recordings', () => ({
  useMeetingRecording: () => ({ recording: null }),
}))
const centerInContainer = vi.hoisted(() => vi.fn())
vi.mock('@/lib/utils/center-in-container', () => ({ centerInContainer }))

const transcript = vi.hoisted(() => ({ transcription: null as unknown, segments: [] as unknown[] }))
vi.mock('@/lib/api/transcriptions', () => ({
  useTranscription: () => ({ transcription: transcript.transcription }),
  useTranscriptionSegments: () => ({ segments: transcript.segments, isLoading: false, isError: undefined }),
}))

// Mock other components
vi.mock('@/components/ui/coaching-sessions/coaching-session-title', () => ({
  CoachingSessionTitle: () => <div>Test Session</div>
}))

vi.mock('@/components/ui/coaching-session-selector', () => ({
  default: () => <div>Session Selector</div>
}))


vi.mock('@/components/ui/coaching-sessions/coaching-session-panel', () => ({
  CoachingSessionPanel: ({ afterSessionLock, noteSelection, onSectionChange, reviewSuggestions }: any) => (
    <div
      data-testid="coaching-session-panel"
      data-review-suggestions={String(reviewSuggestions)}
      data-sections-scope={afterSessionLock?.sections ?? 'None'}
      data-newtopic-scope={afterSessionLock?.newTopic ?? 'None'}
      data-draft-section={noteSelection?.some ? noteSelection.val.section : ''}
      data-draft-text={noteSelection?.some ? noteSelection.val.text : ''}
    >
      Goals
      <button
        data-testid="trigger-section-topics"
        onClick={() => onSectionChange('topics')}
      >Topics</button>
    </div>
  )
}))

vi.mock('@/components/ui/coaching-sessions/coaching-tabs-container', () => ({
  CoachingTabsContainer: ({ onAddFromNote, lockedNoteSections }: any) => (
    <div data-testid="coaching-tabs-container" data-locked-note-sections={(lockedNoteSections ?? []).join(',')}>
      <button
        data-testid="trigger-add-action"
        onClick={() => onAddFromNote('actions', '  Hello from the notes  ')}
      >Add as action</button>
      <button
        data-testid="trigger-add-agreement"
        onClick={() => onAddFromNote('agreements', 'Weekly retro every Friday')}
      >Add as agreement</button>
      <button
        data-testid="trigger-add-goal"
        onClick={() => onAddFromNote('goals', 'Ship the onboarding revamp')}
      >Add as goal</button>
      <button
        data-testid="trigger-add-blank"
        onClick={() => onAddFromNote('actions', '   ')}
      >Add from blank note</button>
    </div>
  )
}))

// Helper to mock role hook with sensible defaults
function mockRoleAsCoach() {
  vi.mocked(useCurrentRelationshipRole).mockReturnValue({
    relationship_role: Some(RelationshipRole.Coach),
    controlsRecording: true,
    isCoachInCurrentRelationship: true,
    isCoacheeInCurrentRelationship: false,
    hasActiveRelationship: true,
    relationshipId: 'rel-123',
    userId: 'user-123',
    coachId: 'user-123',
    coacheeId: 'coachee-456',
  })
}


/**
 * Test Suite: Relationship Auto-Sync Behavior
 *
 * Purpose: Validates that the coaching relationship ID is correctly synced from the current
 * session data to the store in various navigation scenarios, fixing Bug #228 while preserving
 * the fix for Issue #79 (new tab support).
 */
describe('CoachingSessionsPage - Relationship Auto-Sync', () => {
  const mockRouter = {
    push: vi.fn(),
    replace: vi.fn(),
  } as const

  const mockParams = {
    id: 'session-123'
  } as const

  beforeEach(() => {
    vi.clearAllMocks()
    ;(useRouter as any).mockReturnValue(mockRouter)
    ;(useParams as any).mockReturnValue(mockParams)
    ;(useSearchParams as any).mockReturnValue(new URLSearchParams())
    ;(usePathname as any).mockReturnValue('/coaching-sessions/session-123')
    mockRoleAsCoach()
  })

  /**
   * Test: First Load with Empty Store (Issue #79)
   *
   * Scenario: User opens a session URL in a new tab/window with empty sessionStorage
   * Expected: Relationship ID should be synced from session data to store AND refresh called
   * This ensures Issue #79 (new tab support) continues to work
   */
  it('should sync relationship ID on first load with empty store', () => {
    const mockSetRelationshipId = vi.fn()
    const mockRefresh = vi.fn()

    // Session has relationship ID, but store is empty (new tab scenario)
    const mockSession = createMockCoachingSession({
      id: 'session-123',
      coaching_relationship_id: 'rel-123'
    })
    vi.mocked(useCurrentCoachingSession).mockReturnValue({
      currentCoachingSessionId: 'session-123',
      currentCoachingSession: mockSession,
      loadedCoachingSession: Some(mockSession),
      isError: false,
      isLoading: false,
      refresh: vi.fn(),
    })

    vi.mocked(useCurrentCoachingRelationship).mockReturnValue({
      currentCoachingRelationshipId: null, // Empty store
      setCurrentCoachingRelationshipId: mockSetRelationshipId,
      currentCoachingRelationship: null,
      isLoading: false,
      isError: false,
      currentOrganizationId: 'org-123',
      resetCoachingRelationshipState: vi.fn(),
      refresh: mockRefresh,
    })

    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )

    // Should call setCurrentCoachingRelationshipId with the session's relationship ID
    expect(mockSetRelationshipId).toHaveBeenCalledWith('rel-123')
    // Should call refresh to fetch the relationship data
    expect(mockRefresh).toHaveBeenCalled()
  })

  /**
   * Test: Switching Between Sessions with Different Relationships (Bug #228)
   *
   * Scenario: User navigates from Session A (rel-1) to Session B (rel-2)
   * Expected: Relationship ID should update from rel-1 to rel-2 AND refresh called
   * This is the primary fix for Bug #228
   */
  it('should update relationship ID when switching to session with different relationship', () => {
    const mockSetRelationshipId = vi.fn()
    const mockRefresh = vi.fn()

    // Session has relationship ID 'rel-456', but store has stale 'rel-123'
    const mockSession = createMockCoachingSession({
      id: 'session-456',
      coaching_relationship_id: 'rel-456' // Different relationship
    })
    vi.mocked(useCurrentCoachingSession).mockReturnValue({
      currentCoachingSessionId: 'session-456',
      currentCoachingSession: mockSession,
      loadedCoachingSession: Some(mockSession),
      isError: false,
      isLoading: false,
      refresh: vi.fn(),
    })

    vi.mocked(useCurrentCoachingRelationship).mockReturnValue({
      currentCoachingRelationshipId: 'rel-123', // Stale relationship from previous session
      setCurrentCoachingRelationshipId: mockSetRelationshipId,
      currentCoachingRelationship: null,
      isLoading: false,
      isError: false,
      currentOrganizationId: 'org-123',
      resetCoachingRelationshipState: vi.fn(),
      refresh: mockRefresh,
    })

    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )

    // Should call setCurrentCoachingRelationshipId to update to the new relationship
    expect(mockSetRelationshipId).toHaveBeenCalledWith('rel-456')
    // Should call refresh to fetch the new relationship data (fixes stale cache bug)
    expect(mockRefresh).toHaveBeenCalled()
  })

  /**
   * Test: Same Relationship, Different Session
   *
   * Scenario: User navigates from Session A to Session B, both in the same relationship
   * Expected: setCurrentCoachingRelationshipId should NOT be called (optimization)
   * This ensures we don't trigger unnecessary updates
   */
  it('should not update relationship ID when switching to session with same relationship', () => {
    const mockSetRelationshipId = vi.fn()

    // Session and store both have the same relationship ID
    const mockSession = createMockCoachingSession({
      id: 'session-456',
      coaching_relationship_id: 'rel-123' // Same relationship
    })
    vi.mocked(useCurrentCoachingSession).mockReturnValue({
      currentCoachingSessionId: 'session-456',
      currentCoachingSession: mockSession,
      loadedCoachingSession: Some(mockSession),
      isError: false,
      isLoading: false,
      refresh: vi.fn(),
    })

    vi.mocked(useCurrentCoachingRelationship).mockReturnValue({
      currentCoachingRelationshipId: 'rel-123', // Same relationship already in store
      setCurrentCoachingRelationshipId: mockSetRelationshipId,
      currentCoachingRelationship: null,
      isLoading: false,
      isError: false,
      currentOrganizationId: 'org-123',
      resetCoachingRelationshipState: vi.fn(),
      refresh: vi.fn(),
    })

    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )

    // Should NOT call setCurrentCoachingRelationshipId since they match
    expect(mockSetRelationshipId).not.toHaveBeenCalled()
  })

  /**
   * Test: Session Without Relationship ID
   *
   * Scenario: Session data is loaded but doesn't have a coaching_relationship_id
   * Expected: setCurrentCoachingRelationshipId should NOT be called
   * This handles edge cases where session data might be incomplete
   */
  it('should not update relationship ID when session has no relationship', () => {
    const mockSetRelationshipId = vi.fn()

    // Session without relationship ID
    const mockSession = createMockCoachingSession({
      id: 'session-123',
      coaching_relationship_id: undefined as any // No coaching_relationship_id
    })
    vi.mocked(useCurrentCoachingSession).mockReturnValue({
      currentCoachingSessionId: 'session-123',
      currentCoachingSession: mockSession,
      loadedCoachingSession: Some(mockSession),
      isError: false,
      isLoading: false,
      refresh: vi.fn(),
    })

    vi.mocked(useCurrentCoachingRelationship).mockReturnValue({
      currentCoachingRelationshipId: 'rel-123',
      setCurrentCoachingRelationshipId: mockSetRelationshipId,
      currentCoachingRelationship: null,
      isLoading: false,
      isError: false,
      currentOrganizationId: 'org-123',
      resetCoachingRelationshipState: vi.fn(),
      refresh: vi.fn(),
    })

    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )

    // Should NOT call setCurrentCoachingRelationshipId
    expect(mockSetRelationshipId).not.toHaveBeenCalled()
  })

  /**
   * Test: Direct URL Access with Stale Store
   *
   * Scenario: User manually types a session URL while store has a different relationship
   * Expected: Relationship ID should update to match the session from the URL AND refresh called
   * This ensures URL is always the source of truth
   */
  it('should handle direct URL access with stale relationship ID in store', () => {
    const mockSetRelationshipId = vi.fn()
    const mockRefresh = vi.fn()

    // User types URL for session-789 which belongs to rel-789
    // But store has stale rel-123 from previous browsing
    const mockSession = createMockCoachingSession({
      id: 'session-789',
      coaching_relationship_id: 'rel-789'
    })
    vi.mocked(useCurrentCoachingSession).mockReturnValue({
      currentCoachingSessionId: 'session-789',
      currentCoachingSession: mockSession,
      loadedCoachingSession: Some(mockSession),
      isError: false,
      isLoading: false,
      refresh: vi.fn(),
    })

    vi.mocked(useCurrentCoachingRelationship).mockReturnValue({
      currentCoachingRelationshipId: 'rel-123', // Stale from previous session
      setCurrentCoachingRelationshipId: mockSetRelationshipId,
      currentCoachingRelationship: null,
      isLoading: false,
      isError: false,
      currentOrganizationId: 'org-123',
      resetCoachingRelationshipState: vi.fn(),
      refresh: mockRefresh,
    })

    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )

    // Should update to match the URL-based session
    expect(mockSetRelationshipId).toHaveBeenCalledWith('rel-789')
    // Should call refresh to fetch the new relationship data
    expect(mockRefresh).toHaveBeenCalled()
  })
})

/**
 * Test Suite: Header controls
 *
 * Transcript, ⋯ and Join render disabled until the session and its relationship load.
 */
describe('CoachingSessionsPage - header controls', () => {
  const mockSession = createMockCoachingSession({ id: 'session-123', coaching_relationship_id: 'rel-123' })

  const serveRelationship = (id: string | null) =>
    vi.mocked(useCurrentCoachingRelationship).mockReturnValue({
      currentCoachingRelationshipId: 'rel-123',
      setCurrentCoachingRelationshipId: vi.fn(),
      currentCoachingRelationship: id ? ({ id } as never) : null,
      isLoading: false,
      isError: false,
      currentOrganizationId: 'org-123',
      resetCoachingRelationshipState: vi.fn(),
      refresh: vi.fn(),
    })

  const renderPage = () =>
    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )

  const controls = () => [
    screen.getByRole('button', { name: /transcript/i }),
    screen.getByTestId('session-header-menu'),
    screen.getByTestId('join-meeting-button'),
  ]

  const replace = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    ;(useRouter as any).mockReturnValue({ push: vi.fn(), replace })
    ;(useParams as any).mockReturnValue({ id: 'session-123' })
    ;(useSearchParams as any).mockReturnValue(new URLSearchParams())
    ;(usePathname as any).mockReturnValue('/coaching-sessions/session-123')
    mockRoleAsCoach()
    vi.mocked(useCurrentCoachingSession).mockReturnValue({
      currentCoachingSessionId: 'session-123',
      currentCoachingSession: mockSession,
      loadedCoachingSession: Some(mockSession),
      isError: false,
      isLoading: false,
      refresh: vi.fn(),
    })
  })

  it('orders transcript, ⋯, Join and enables them once the relationship loads', () => {
    serveRelationship('rel-123')
    renderPage()

    const [transcript, menu, join] = controls()
    expect(transcript.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(menu.compareDocumentPosition(join) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    controls().forEach((control) => expect(control).toBeEnabled())
  })

  it('passes the role to Join once the relationship loads', () => {
    serveRelationship('rel-123')
    renderPage()
    expect(screen.getByTestId('join-meeting-button')).toHaveAttribute('data-controls-recording', 'true')
    expect(screen.getByTestId('join-meeting-button')).toHaveAttribute('data-viewer-role', RelationshipRole.Coach)
  })

  it.each([
    [undefined, 'No meeting link set', "Your coach hasn't added a meeting link yet."],
    ['https://meet.google.com/abc', 'No transcript yet', 'It will show here after your coach records the session.'],
  ])('advises a coachee in the transcript panel once the relationship loads (link: %s)', (meeting_url, title, advice) => {
    const session = { ...mockSession, meeting_url }
    ;(useSearchParams as any).mockReturnValue(new URLSearchParams('transcript=1'))
    vi.mocked(useCurrentRelationshipRole).mockReturnValue({
      relationship_role: Some(RelationshipRole.Coachee),
      canScheduleSessions: false,
      seesAllActions: false,
      controlsRecording: false,
    })
    vi.mocked(useCurrentCoachingSession).mockReturnValue({
      currentCoachingSessionId: 'session-123',
      currentCoachingSession: session,
      loadedCoachingSession: Some(session),
      isError: false,
      isLoading: false,
      refresh: vi.fn(),
    })

    serveRelationship('rel-other')
    const { unmount } = renderPage()
    expect(screen.getByText(title).parentElement).toHaveTextContent(new RegExp(`^${title}$`))
    unmount()

    serveRelationship('rel-123')
    renderPage()
    expect(screen.getByText(advice)).toBeInTheDocument()
  })

  it.each([
    ['loads or fails', null],
    ['still serves another relationship', 'rel-other'],
  ])('keeps Join and the transcript working, opening only, while the relationship %s', async (_, id) => {
    serveRelationship(id)
    renderPage()
    const [transcript, menu, join] = controls()
    expect(menu).toBeDisabled()
    expect(join).toBeEnabled()
    expect(join).toHaveAttribute('data-controls-recording', 'false')
    expect(join).toHaveAttribute('data-viewer-role', 'unknown')
    expect(transcript).toBeEnabled()
    await userEvent.click(transcript)
    expect(replace).toHaveBeenCalledWith(expect.stringContaining('transcript'), expect.anything())
  })

  it('no longer renders a share link', () => {
    serveRelationship('rel-123')
    renderPage()
    expect(screen.queryByText(/share link/i)).not.toBeInTheDocument()
  })
})

/**
 * Test Suite: After-session lock scopes emitted by the page
 *
 * The page emits per-concern lock SCOPES by session timing; the panel resolves
 * them against the viewer's role (covered by isLockedFor unit tests). So these
 * page-level assertions are timing-based and role-independent.
 */
describe('CoachingSessionsPage - after-session lock scopes', () => {
  // A date far in the past so isPastSession always returns true
  const pastDate = '2020-01-01T10:00:00.000Z'
  // A date far in the future so isPastSession always returns false
  const futureDate = '2099-12-31T10:00:00.000Z'

  beforeEach(() => {
    vi.clearAllMocks()
    ;(useRouter as any).mockReturnValue({ push: vi.fn(), replace: vi.fn() })
    ;(useParams as any).mockReturnValue({ id: 'session-123' })
    ;(useSearchParams as any).mockReturnValue(new URLSearchParams())
    ;(usePathname as any).mockReturnValue('/coaching-sessions/session-123')

    vi.mocked(useCurrentCoachingRelationship).mockReturnValue({
      currentCoachingRelationshipId: 'rel-123',
      setCurrentCoachingRelationshipId: vi.fn(),
      currentCoachingRelationship: null,
      isLoading: false,
      isError: false,
      currentOrganizationId: 'org-123',
      resetCoachingRelationshipState: vi.fn(),
      refresh: vi.fn(),
    })
  })

  function renderForSessionDate(date: string, role: Option<RelationshipRole> = Some(RelationshipRole.Coach)) {
    // The panel's scopes are role-independent; the notes' locked sections aren't.
    mockRoleAsCoach()
    vi.mocked(useCurrentRelationshipRole).mockReturnValue({
      ...vi.mocked(useCurrentRelationshipRole)(),
      relationship_role: role,
    })
    const mockSession = createMockCoachingSession({
      id: 'session-123',
      coaching_relationship_id: 'rel-123',
      date,
    })
    vi.mocked(useCurrentCoachingSession).mockReturnValue({
      currentCoachingSessionId: 'session-123',
      currentCoachingSession: mockSession,
      loadedCoachingSession: Some(mockSession),
      isError: false,
      isLoading: false,
      refresh: vi.fn(),
    })
    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )
    return screen.getByTestId('coaching-session-panel')
  }

  it('locks sections (coachee) and new-topic (both) once the session has ended', () => {
    const panel = renderForSessionDate(pastDate)
    expect(panel).toHaveAttribute('data-sections-scope', 'coachee')
    expect(panel).toHaveAttribute('data-newtopic-scope', 'Both')
  })

  it.each([
    { name: 'coachee', role: Some(RelationshipRole.Coachee), date: pastDate, locked: 'agreements' },
    { name: 'coach', role: Some(RelationshipRole.Coach), date: pastDate, locked: '' },
    { name: 'coachee', role: Some(RelationshipRole.Coachee), date: futureDate, locked: '' },
    // Unknown role falls back to the coachee, matching the panel.
    { name: 'unknown role', role: None, date: pastDate, locked: 'agreements' },
  ])('notes lock "$locked" for a $name ($date)', ({ role, date, locked }) => {
    renderForSessionDate(date, role)
    expect(screen.getByTestId('coaching-tabs-container')).toHaveAttribute(
      'data-locked-note-sections',
      locked
    )
  })

  it('locks nothing while the session is still current', () => {
    const panel = renderForSessionDate(futureDate)
    expect(panel).toHaveAttribute('data-sections-scope', 'None')
    expect(panel).toHaveAttribute('data-newtopic-scope', 'None')
  })

  describe('while showing another zone', () => {
    afterEach(() => {
      vi.useRealTimers()
      zones.display = 'America/Chicago'
    })

    // 6 PM Dec 3 in Chicago, already 9 AM Dec 4 in Tokyo.
    it('locks at the end of the profile zone\'s day, not the shown zone\'s', () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      // 3:30 AM Dec 4 in Chicago, past its Dec 3; still Dec 4 in Tokyo.
      vi.setSystemTime(new Date('2026-12-04T09:30:00Z'))
      zones.display = 'Asia/Tokyo'
      const panel = renderForSessionDate('2026-12-04T00:00:00.000Z')
      expect(panel).toHaveAttribute('data-sections-scope', 'coachee')
    })
  })
})

/**
 * Test Suite: Layout panel visibility across URL states
 *
 * Purpose: Asserts that the page renders / hides the transcript panel
 * correctly across the layout URL states. These tests guard the bug fix
 * for "open transcript → maximize notes → restore leaves transcript
 * hidden": the fix relies on the notes-maximize toggle preserving
 * `?transcript=1` in the URL, and this suite confirms the page renders
 * the correct panels for each URL variant.
 */
describe('CoachingSessionsPage - Panel visibility across URL states', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(useRouter as any).mockReturnValue({ push: vi.fn(), replace: vi.fn() })
    ;(useParams as any).mockReturnValue({ id: 'session-123' })
    ;(usePathname as any).mockReturnValue('/coaching-sessions/session-123')
    mockRoleAsCoach()

    const mockSession = createMockCoachingSession({
      id: 'session-123',
      coaching_relationship_id: 'rel-123',
    })
    vi.mocked(useCurrentCoachingSession).mockReturnValue({
      currentCoachingSessionId: 'session-123',
      currentCoachingSession: mockSession,
      loadedCoachingSession: Some(mockSession),
      isError: false,
      isLoading: false,
      refresh: vi.fn(),
    })

    vi.mocked(useCurrentCoachingRelationship).mockReturnValue({
      currentCoachingRelationshipId: 'rel-123',
      setCurrentCoachingRelationshipId: vi.fn(),
      currentCoachingRelationship: null,
      isLoading: false,
      isError: false,
      currentOrganizationId: 'org-123',
      resetCoachingRelationshipState: vi.fn(),
      refresh: vi.fn(),
    })
  })

  it('renders the transcript panel when ?transcript=1', () => {
    ;(useSearchParams as any).mockReturnValue(new URLSearchParams('transcript=1'))
    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )
    expect(screen.getByRole('heading', { name: 'Transcript' })).toBeInTheDocument()
    expect(screen.getByTestId('coaching-tabs-container')).toBeInTheDocument()
  })

  it('hides the transcript panel while Notes is maximized, even if ?transcript=1 is still set', () => {
    // This is the critical state: transcript was open, user maximized notes,
    // URL preserved transcript=1 so restoring brings the transcript back.
    ;(useSearchParams as any).mockReturnValue(
      new URLSearchParams('transcript=1&focus=notes')
    )
    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )
    expect(screen.queryByRole('heading', { name: 'Transcript' })).not.toBeInTheDocument()
    expect(screen.getByTestId('coaching-tabs-container')).toBeInTheDocument()
  })

  it('re-renders the transcript panel after unmaximizing Notes (?transcript=1 preserved)', () => {
    // Simulates the URL state that toggleNotesMaximized writes when
    // restoring from a notes-maximize with transcript still open.
    ;(useSearchParams as any).mockReturnValue(new URLSearchParams('transcript=1'))
    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )
    expect(screen.getByRole('heading', { name: 'Transcript' })).toBeInTheDocument()
  })

  describe('with a completed transcript', () => {
    const viewedTranscripts = () =>
      JSON.parse(localStorage.getItem('ui-preferences-store') ?? '{}').state?.viewedTranscripts

    beforeEach(() => {
      localStorage.clear()
      transcript.transcription = { id: 'tx-1', status: 'completed' }
    })

    afterEach(() => {
      transcript.transcription = null
      transcript.segments = []
    })

    const SEGMENTS = ['seg-1', 'seg-2'].map((id, i) => ({
      id,
      transcription_id: 'tx-1',
      speaker_label: 'Jim Hodapp',
      speaker_user_id: None,
      speaker_role: None,
      text: `Line ${id}`,
      start_ms: i * 1000,
      end_ms: i * 1000 + 500,
      created_at: '2026-10-11T15:00:00Z',
    }))
    const page = () => (
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )
    const atUrl = (query: string) =>
      (useSearchParams as any).mockReturnValue(new URLSearchParams(query))
    const routerReplace = () => {
      const replace = vi.fn()
      ;(useRouter as any).mockReturnValue({ push: vi.fn(), replace })
      return replace
    }

    it('jumps to a linked segment and drops the param', async () => {
      const replace = routerReplace()
      transcript.segments = SEGMENTS
      atUrl('transcript=1&segment=seg-2')
      render(page())
      expect(await screen.findByTestId('transcript-jump-mark')).toHaveTextContent('Line seg-2')
      expect(centerInContainer).toHaveBeenCalledTimes(1)
      expect(replace).toHaveBeenCalledWith('/coaching-sessions/session-123?transcript=1', {
        scroll: false,
      })
    })

    it('jumps once when the URL changes again before the param is dropped', async () => {
      routerReplace()
      transcript.segments = SEGMENTS
      atUrl('transcript=1&segment=seg-2')
      const { rerender } = render(page())
      await screen.findByTestId('transcript-jump-mark')
      atUrl('transcript=1&segment=seg-2&panel=goals')
      rerender(page())
      await waitFor(() => expect(screen.getByTestId('transcript-jump-mark')).toBeInTheDocument())
      expect(centerInContainer).toHaveBeenCalledTimes(1)
    })

    it('drops a linked segment without jumping when the transcript is closed', async () => {
      const replace = routerReplace()
      transcript.segments = SEGMENTS
      atUrl('segment=seg-2')
      const { rerender } = render(page())
      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith('/coaching-sessions/session-123', { scroll: false })
      )
      atUrl('transcript=1')
      rerender(page())
      await screen.findByText('Line seg-2')
      expect(screen.queryByTestId('transcript-jump-mark')).not.toBeInTheDocument()
    })

    it('drops a jump the transcript was closed before carrying out', async () => {
      routerReplace()
      atUrl('transcript=1&segment=seg-2')
      const { rerender } = render(page())
      atUrl('')
      rerender(page())
      transcript.segments = SEGMENTS
      atUrl('transcript=1')
      rerender(page())
      await screen.findByText('Line seg-2')
      expect(screen.queryByTestId('transcript-jump-mark')).not.toBeInTheDocument()
    })

    it('keeps a review request for the visit and drops it from the URL', async () => {
      const replace = routerReplace()
      atUrl('tab=actions&review=suggestions')
      const { rerender } = render(page())
      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith('/coaching-sessions/session-123?tab=actions', {
          scroll: false,
        })
      )
      atUrl('tab=actions')
      rerender(page())
      expect(screen.getByTestId('coaching-session-panel')).toHaveAttribute(
        'data-review-suggestions',
        'true'
      )
    })

    it('opens Actions for a review link without a section', async () => {
      const replace = routerReplace()
      atUrl('review=suggestions')
      render(page())
      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith('/coaching-sessions/session-123?panel=actions', {
          scroll: false,
        })
      )
    })

    it('drops a one-time ?actions with the review param in one replace', async () => {
      const replace = routerReplace()
      atUrl('tab=actions&review=suggestions&actions=due')
      render(page())
      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith('/coaching-sessions/session-123?tab=actions', {
          scroll: false,
        })
      )
      expect(replace).toHaveBeenCalledTimes(1)
    })

    it('drops an empty segment param', async () => {
      const replace = routerReplace()
      atUrl('transcript=1&segment=')
      render(page())
      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith('/coaching-sessions/session-123?transcript=1', {
          scroll: false,
        })
      )
    })

    it('marks the transcript viewed when the page loads with it open', async () => {
      ;(useSearchParams as any).mockReturnValue(new URLSearchParams('transcript=1'))
      render(
        <TestProviders>
          <CoachingSessionsPage />
        </TestProviders>
      )
      await waitFor(() => expect(viewedTranscripts()).toEqual({ 'session-123': 'tx-1' }))
    })

    it('leaves it unviewed while Notes is maximized over it', () => {
      ;(useSearchParams as any).mockReturnValue(new URLSearchParams('transcript=1&focus=notes'))
      render(
        <TestProviders>
          <CoachingSessionsPage />
        </TestProviders>
      )
      expect(viewedTranscripts()?.['session-123']).toBeUndefined()
    })

    it('leaves it unviewed while the transcript is closed', () => {
      ;(useSearchParams as any).mockReturnValue(new URLSearchParams())
      render(
        <TestProviders>
          <CoachingSessionsPage />
        </TestProviders>
      )
      expect(viewedTranscripts()?.['session-123']).toBeUndefined()
    })
  })

  it('hides Notes when the transcript is maximized', () => {
    ;(useSearchParams as any).mockReturnValue(
      new URLSearchParams('transcript=1&focus=transcript')
    )
    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )
    expect(screen.getByRole('heading', { name: 'Transcript' })).toBeInTheDocument()
    expect(screen.queryByTestId('coaching-tabs-container')).not.toBeInTheDocument()
  })

  it('shows neither focus panel in the default state', () => {
    ;(useSearchParams as any).mockReturnValue(new URLSearchParams())
    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )
    expect(screen.queryByRole('heading', { name: 'Transcript' })).not.toBeInTheDocument()
    expect(screen.getByTestId('coaching-tabs-container')).toBeInTheDocument()
    expect(screen.getByTestId('coaching-session-panel')).toBeInTheDocument()
  })
})

/**
 * Test Suite: Add from notes selection
 *
 * Validates the page-level bridge from the notes "Add as …" affordance: the
 * selected text is trimmed and handed to the panel as a NoteSelection carrying
 * its target section, and (when the panel is already expanded) the URL is
 * pinned to panel=<section>. One mechanism, all three entity sections.
 */
describe('CoachingSessionsPage - Add from notes selection', () => {
  const mockReplace = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    ;(useRouter as any).mockReturnValue({ push: vi.fn(), replace: mockReplace })
    ;(useParams as any).mockReturnValue({ id: 'session-123' })
    ;(useSearchParams as any).mockReturnValue(new URLSearchParams())
    ;(usePathname as any).mockReturnValue('/coaching-sessions/session-123')
    // PR preview: the browser path carries basePath, usePathname() doesn't
    window.history.replaceState({}, '', '/pr-428/coaching-sessions/session-123')
    mockRoleAsCoach()

    const mockSession = createMockCoachingSession({
      id: 'session-123',
      coaching_relationship_id: 'rel-123',
    })
    vi.mocked(useCurrentCoachingSession).mockReturnValue({
      currentCoachingSessionId: 'session-123',
      currentCoachingSession: mockSession,
      loadedCoachingSession: Some(mockSession),
      isError: false,
      isLoading: false,
      refresh: vi.fn(),
    })

    vi.mocked(useCurrentCoachingRelationship).mockReturnValue({
      currentCoachingRelationshipId: 'rel-123',
      setCurrentCoachingRelationshipId: vi.fn(),
      currentCoachingRelationship: null,
      isLoading: false,
      isError: false,
      currentOrganizationId: 'org-123',
      resetCoachingRelationshipState: vi.fn(),
      refresh: vi.fn(),
    })
  })

  afterEach(() => {
    window.history.replaceState({}, '', '/')
  })

  it.each([
    { testId: 'trigger-add-action', section: 'actions', text: 'Hello from the notes' },
    { testId: 'trigger-add-agreement', section: 'agreements', text: 'Weekly retro every Friday' },
    { testId: 'trigger-add-goal', section: 'goals', text: 'Ship the onboarding revamp' },
  ])(
    'passes the trimmed selection to the panel and pins panel=$section in the URL',
    async ({ testId, section, text }) => {
      const user = userEvent.setup()
      render(
        <TestProviders>
          <CoachingSessionsPage />
        </TestProviders>
      )

      await user.click(screen.getByTestId(testId))

      // Trim guard + correct section/text handed to the panel.
      const panel = screen.getByTestId('coaching-session-panel')
      expect(panel.getAttribute('data-draft-section')).toBe(section)
      expect(panel.getAttribute('data-draft-text')).toBe(text)

      // Panel is expanded by default, so the deferred URL sync fires. Topics is
      // the default section now, so every notes-routing target (actions,
      // agreements, goals) pins panel=<section>.
      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith(
          `/coaching-sessions/session-123?panel=${section}`,
          expect.objectContaining({ scroll: false })
        )
      })
    }
  )

  it('drops the panel param for the default Topics section', async () => {
    ;(useSearchParams as any).mockReturnValue(new URLSearchParams('panel=goals'))
    const user = userEvent.setup()
    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )

    await user.click(screen.getByTestId('trigger-section-topics'))

    expect(mockReplace).toHaveBeenCalledWith('/coaching-sessions/session-123', { scroll: false })
  })

  it('ignores a whitespace-only selection (no draft, no URL change)', async () => {
    const user = userEvent.setup()
    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )

    await user.click(screen.getByTestId('trigger-add-blank'))

    // Guard bails before setting a draft or touching the URL.
    expect(
      screen.getByTestId('coaching-session-panel').getAttribute('data-draft-text')
    ).toBe('')
    expect(mockReplace).not.toHaveBeenCalledWith(
      expect.stringContaining('panel='),
      expect.anything()
    )
  })
})

describe('CoachingSessionsPage - session load errors', () => {
  const sessionError = (status: number) =>
    new EntityApiError(
      'GET',
      '/coaching_sessions/session-123',
      Object.assign(new Error('Request failed'), {
        isAxiosError: true,
        response: { status, statusText: 'Error', data: {} },
      })
    )

  const renderWithSessionError = (status: number) => {
    vi.mocked(useCurrentCoachingSession).mockReturnValue({
      currentCoachingSessionId: 'session-123',
      currentCoachingSession: null,
      loadedCoachingSession: None,
      isError: sessionError(status),
      isLoading: false,
      refresh: vi.fn(),
    })
    render(
      <TestProviders>
        <CoachingSessionsPage />
      </TestProviders>
    )
  }

  beforeEach(() => {
    vi.clearAllMocks()
    ;(useRouter as any).mockReturnValue({ push: vi.fn(), replace: vi.fn(), back: vi.fn() })
    ;(useParams as any).mockReturnValue({ id: 'session-123' })
    ;(useSearchParams as any).mockReturnValue(new URLSearchParams())
    ;(usePathname as any).mockReturnValue('/coaching-sessions/session-123')
    mockRoleAsCoach()

    vi.mocked(useCurrentCoachingRelationship).mockReturnValue({
      currentCoachingRelationshipId: 'rel-123',
      setCurrentCoachingRelationshipId: vi.fn(),
      currentCoachingRelationship: null,
      isLoading: false,
      isError: false,
      currentOrganizationId: 'org-123',
      resetCoachingRelationshipState: vi.fn(),
      refresh: vi.fn(),
    })
  })

  it('shows not found, not the editor, for an unknown session', () => {
    renderWithSessionError(404)

    expect(screen.getByRole('heading', { name: 'Coaching Session Not Found' })).toBeInTheDocument()
    expect(screen.queryByText('Coaching Session Access Denied')).not.toBeInTheDocument()
    expect(screen.queryByTestId('join-meeting-button')).not.toBeInTheDocument()
  })

  it('shows access denied for a session the viewer cannot open', () => {
    renderWithSessionError(403)

    expect(screen.getByRole('heading', { name: 'Coaching Session Access Denied' })).toBeInTheDocument()
    expect(screen.queryByText('Coaching Session Not Found')).not.toBeInTheDocument()
  })

  it('keeps the session page up on a retryable 503', () => {
    renderWithSessionError(503)

    expect(screen.queryByText('Coaching Session Not Found')).not.toBeInTheDocument()
    expect(screen.queryByText('Coaching Session Access Denied')).not.toBeInTheDocument()
    expect(screen.getByTestId('join-meeting-button')).toBeInTheDocument()
  })
})
