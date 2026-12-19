import type { BrowserContext, Page } from '@playwright/test'
import {
  AUTH_STORE_STATE,
  MOCK_USER_ID,
  MOCK_ORGANIZATIONS,
  json,
  mockCommonApiRoutes,
  mockRelationship,
  setupAuthentication,
  type MockCoachingRelationship,
} from './helpers'

// Shared mocks for the Members page specs.

export const ORG_ID = 'org-1'
export const MEMBERS_URL = `/organizations/${ORG_ID}/members`

type OrgRole = 'Admin' | 'User'
type InviteStatus = 'pending' | 'expired' | null

const role = (userId: string, kind: OrgRole) => ({
  id: `role-${userId}`,
  user_id: userId,
  role: kind,
  organization_id: ORG_ID,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
})

export type MockMember = ReturnType<typeof member>

export const member = (id: string, name: string, kind: OrgRole = 'User', invite_status: InviteStatus = null) => {
  const [first_name, last_name] = name.split(' ')
  return {
    id,
    email: `${first_name.toLowerCase()}@example.com`,
    first_name,
    last_name,
    display_name: name,
    timezone: 'America/Chicago',
    roles: [role(id, kind)],
    invite_status,
  }
}

/** The signed-in user, an organization admin. */
export const SELF = member(MOCK_USER_ID, 'Test User', 'Admin')

const seat = (m: MockMember) => ({ first_name: m.first_name, last_name: m.last_name, email: m.email })

export const pairing = (
  id: string,
  coach: MockMember,
  coachee: MockMember,
  kind: 'coaching' | 'colleague' = 'coaching'
): MockCoachingRelationship =>
  mockRelationship(
    id,
    { organization_id: ORG_ID, coach_id: coach.id, coachee_id: coachee.id, kind, viewer: null },
    { coach: seat(coach), coachee: seat(coachee) }
  )

/** Signs in as SELF, an organization admin; registered before the member routes so they win. */
export async function signInAsAdmin(
  page: Page,
  context: BrowserContext,
  relationships: MockCoachingRelationship[] = []
): Promise<void> {
  await setupAuthentication(page, context)
  const auth = { ...AUTH_STORE_STATE, state: { ...AUTH_STORE_STATE.state, userSession: SELF } }
  await page.addInitScript((stored) => localStorage.setItem('auth-store', stored), JSON.stringify(auth))
  await mockCommonApiRoutes(page, { relationships })
  await page.route((url) => url.pathname.endsWith(`/organizations/${ORG_ID}`), (route) =>
    route.fulfill(json(MOCK_ORGANIZATIONS[0]))
  )
}

/** The member list, read fresh on every request so a test can change it. */
export async function mockMembers(page: Page, members: () => MockMember[]): Promise<void> {
  await page.route('**/organizations/*/users', (route) => route.fulfill(json(members())))
}

export async function mockActivity(page: Page, activity: unknown[]): Promise<void> {
  await page.route('**/organizations/*/user_activity', (route) => route.fulfill(json(activity)))
}

export const actionsFor = (page: Page, name: string) =>
  page.getByRole('button', { name: `Actions for ${name}` }).first()

/** The row holding `name`'s first appearance: its avatar, cells and ⋯. */
export const rowOf = (page: Page, name: string) =>
  page.getByText(name, { exact: true }).first().locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " group ")][1]')
