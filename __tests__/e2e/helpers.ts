import type { Page, BrowserContext } from '@playwright/test'

// ---------------------------------------------------------------------------
// Mock API response types – these mirror the domain types in src/types/ but
// use `string` for date fields because JSON API responses contain ISO strings
// (ts-luxon DateTime transformation happens inside SWR hooks, not in the raw
// response). Keep these in sync with the corresponding domain interfaces.
// ---------------------------------------------------------------------------

/** Mirrors CoachingRelationshipWithUserNames (src/types/coaching-relationship.ts) */
export interface MockCoachingRelationship {
  id: string
  coach_id: string
  coachee_id: string
  organization_id: string
  created_at: string
  updated_at: string
  kind: string
  /** Always [coach seat, coachee seat]. */
  participants: MockParticipant[]
  viewer: MockRelationshipViewer | null
  suggests_actions: boolean
  scheduling_blocked_by: string | null
}

type MockRole = 'coach' | 'coachee' | 'colleague'

/** Mirrors Participant (src/types/participant.ts) */
export interface MockParticipant {
  id: string
  first_name: string
  last_name: string
  email: string
  role: MockRole
  is_member: boolean
  timezone?: string
}

/** Mirrors RelationshipViewer: what the backend says the signed-in user may do. */
interface MockRelationshipViewer {
  role: MockRole
  can_schedule_sessions: boolean
  sees_all_actions: boolean
}

export const COACH_VIEWER: MockRelationshipViewer = {
  role: 'coach',
  can_schedule_sessions: true,
  sees_all_actions: true,
}

export const COACHEE_VIEWER: MockRelationshipViewer = {
  role: 'coachee',
  can_schedule_sessions: false,
  sees_all_actions: false,
}

export const COLLEAGUE_VIEWER: MockRelationshipViewer = {
  role: 'colleague',
  can_schedule_sessions: true,
  sees_all_actions: true,
}

/** Mirrors CoachingSession (src/types/coaching-session.ts) */
interface MockCoachingSession {
  id: string
  coaching_relationship_id: string
  date: string
  created_at: string
  updated_at: string
}

/** Mirrors Organization (src/types/organization.ts) */
interface MockOrganization {
  id: string
  name: string
  logo?: string
  slug: string
  created_at: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// Mock data – mirrors the real Zustand persist shapes (including version
// numbers) so the stores can rehydrate without migration errors.
// ---------------------------------------------------------------------------

export const MOCK_USER_ID = 'user-123'

/**
 * auth-store lives in localStorage with version 2.
 * `userSession` must be a full User object matching the User interface
 * (src/types/user.ts). Each `roles[].role` must match a Role enum value
 * (Role.User = "User").
 */
export const AUTH_STORE_STATE = {
  state: {
    userId: MOCK_USER_ID,
    userSession: {
      id: MOCK_USER_ID,
      email: 'test@example.com',
      first_name: 'Test',
      last_name: 'User',
      display_name: 'Test User',
      timezone: 'America/Chicago',
      roles: [
        {
          id: 'role-1',
          user_id: MOCK_USER_ID,
          role: 'User', // Must match Role.User enum value
          organization_id: 'org-1',
          created_at: '2024-01-01T00:00:00Z',
          updated_at: '2024-01-01T00:00:00Z',
        },
      ],
      invite_status: null,
    },
    isLoggedIn: true,
    isCurrentCoach: false,
    isACoach: true,
    canScheduleSessions: true,
  },
  version: 2,
}

/**
 * organization-state-store lives in localStorage with version 2.
 */
export const ORGANIZATION_STORE_STATE = {
  state: { currentOrganizationId: 'org-1' },
  version: 2,
}

export const MOCK_ORGANIZATIONS: MockOrganization[] = [
  {
    id: 'org-1',
    name: 'Acme Corp',
    slug: 'acme-corp',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
  },
]

type MockSeat = Partial<Omit<MockParticipant, 'id' | 'role'>>

/** Names, emails and membership for each seat; ids and roles come from the relationship. */
export interface MockSeats {
  coach?: MockSeat
  coachee?: MockSeat
}

/** Build a mock coaching relationship with sensible defaults. */
export function mockRelationship(
  id: string,
  overrides: Partial<Omit<MockCoachingRelationship, 'participants'>> = {},
  seats: MockSeats = {}
): MockCoachingRelationship {
  const base = {
    id,
    coach_id: `coach-${id}`,
    coachee_id: `coachee-${id}`,
    organization_id: 'org-1',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    kind: 'coaching',
    viewer: COACH_VIEWER,
    suggests_actions: true,
    scheduling_blocked_by: null,
    ...overrides,
  }
  const colleague = base.kind === 'colleague'
  return {
    ...base,
    participants: [
      {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        is_member: true,
        ...seats.coach,
        id: base.coach_id,
        role: colleague ? 'colleague' : 'coach',
      },
      {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        is_member: true,
        ...seats.coachee,
        id: base.coachee_id,
        role: colleague ? 'colleague' : 'coachee',
      },
    ],
  }
}

/** The top-level `participants` of an include=relationship session. */
export function sessionParticipants(
  relationship: MockCoachingRelationship
): MockParticipant[] {
  return relationship.participants
}

const seat = (name: string) => {
  const [first_name, last_name] = name.split(' ')
  return { first_name, last_name }
}

/** The signed-in user coaching `coachee` ("First Last"). */
export const relationship = (id: string, coacheeId: string, coachee: string) =>
  mockRelationship(
    id,
    { coach_id: MOCK_USER_ID, coachee_id: coacheeId, viewer: COACH_VIEWER },
    { coach: seat('Test User'), coachee: seat(coachee) }
  )

/** A 200 JSON response wrapping `data` the way the backend does. */
export const json = (data: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }) })

export const SINGLE_RELATIONSHIP = [mockRelationship('rel-1')]

export const MULTIPLE_RELATIONSHIPS = [
  mockRelationship('rel-1'),
  mockRelationship(
    'rel-2',
    { coach_id: 'coach-2', coachee_id: 'coachee-2' },
    {
      coach: { first_name: 'Bob', last_name: 'Johnson', email: 'bob@example.com' },
      coachee: { first_name: 'Alice', last_name: 'Brown', email: 'alice@example.com' },
    }
  ),
]

// ---------------------------------------------------------------------------
// Setup helpers
// ---------------------------------------------------------------------------

/**
 * Hide the Next.js dev overlay.
 *
 * Locally the suite runs against `next dev`, whose overlay portal is fixed to a
 * corner of the viewport and swallows pointer events aimed at anything beneath
 * it — toast action buttons especially. It only takes an error to appear (the
 * mocked SSE endpoint is enough), so tests that pass in CI against the
 * standalone server fail locally on a click that never lands.
 */
async function hideDevOverlay(page: Page) {
  await page.addInitScript(() => {
    const hide = () => {
      const style = document.createElement('style')
      style.textContent = 'nextjs-portal { display: none !important; }'
      document.head.appendChild(style)
    }
    if (document.head) hide()
    else document.addEventListener('DOMContentLoaded', hide)
  })
}

/**
 * Inject auth + org state into localStorage and add a session cookie so the
 * app treats the browser as authenticated.
 *
 * Note: `addInitScript` runs before every page load (including reloads).
 * If a test needs to mutate storage and then reload, it should not call this
 * helper — instead manage the init script and cookies manually.
 */
export async function setupAuthentication(
  page: Page,
  context: BrowserContext
) {
  await hideDevOverlay(page)

  const authJson = JSON.stringify(AUTH_STORE_STATE)
  const orgJson = JSON.stringify(ORGANIZATION_STORE_STATE)

  await page.addInitScript(
    ({ auth, org }) => {
      localStorage.setItem('auth-store', auth)
      localStorage.setItem('organization-state-store', org)
    },
    { auth: authJson, org: orgJson }
  )

  await context.addCookies([
    {
      name: 'id',
      value: 'mock-session-id-123',
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    },
  ])
}

/**
 * Set up API route mocks that almost every e2e test needs: session validation,
 * organizations list, coaching relationships, and coaching sessions.
 */
export async function mockCommonApiRoutes(
  page: Page,
  options: {
    relationships?: MockCoachingRelationship[]
    coachingSessions?: MockCoachingSession[]
  } = {}
) {
  const { relationships = SINGLE_RELATIONSHIP, coachingSessions = [] } =
    options

  // Route handlers are matched in LIFO order (last registered wins).
  // Register the catch-all first, then more specific patterns.
  //
  // The backend runs on port 4000 with no /api/ prefix, so route patterns
  // must match that URL structure. Matched by port, not host, so a dev server
  // pointed at another host (a phone test over Tailscale) still stays mocked.

  // Catch-all for any backend requests not handled below (actions,
  // user_coaching_roles, etc.) to prevent hanging requests.
  await page.route((url) => url.port === '4000', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: [] }),
    })
  })

  await page.route('**/users/validate_session', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: { user_id: MOCK_USER_ID, is_valid: true },
      }),
    })
  })

  await page.route('**/coaching_sessions**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: coachingSessions }),
    })
  })

  // Nobody is busy; the catch-all's empty list would read as a failed calendar.
  await page.route(
    (url) => url.pathname.endsWith('/busy_times'),
    async (route) => {
      const query = new URL(route.request().url()).searchParams
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { from: query.get('from'), to: query.get('to'), busy: [] } }),
      })
    }
  )

  await page.route('**/coaching_relationships**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: relationships }),
    })
  })

  // Matched on pathname rather than a glob: the real request carries a
  // `?user_id=` query that `**/organizations` does not match, which silently
  // handed this endpoint to the catch-all above and told the app the user
  // belonged to no organizations. A `**/organizations**` glob would fix that
  // but would also swallow the `/organizations/{id}/coaching_relationships`
  // sub-routes that individual specs mock.
  await page.route(
    (url) => url.pathname.endsWith('/organizations'),
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: MOCK_ORGANIZATIONS }),
      })
    }
  )
}
