import { test, expect, type Page } from '@playwright/test'
import {
  setupAuthentication,
  mockCommonApiRoutes,
  MOCK_USER_ID,
  SINGLE_RELATIONSHIP,
  mockRelationship,
} from './helpers'

// The profile summary the person pill opens on the session page.

test.use({ timezoneId: 'America/Chicago', locale: 'en-US', viewport: { width: 1280, height: 800 } })

const SESSION_ID = 'session-profile-1'
const RELATIONSHIP = mockRelationship(
  SINGLE_RELATIONSHIP[0].id,
  { coach_id: MOCK_USER_ID },
  { coachee: { timezone: 'Europe/Lisbon' } }
)

const SESSION = {
  id: SESSION_ID,
  coaching_relationship_id: RELATIONSHIP.id,
  date: '2026-12-03T15:00:00Z',
  duration_minutes: 60,
  created_at: '2026-01-01T12:00:00Z',
  updated_at: '2026-01-01T12:00:00Z',
}

const NOW = '2026-12-03T14:00:00Z'
const LAST_ACTIVE = '2026-12-03T12:00:00Z'

const json = (data: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ status_code: 200, data }),
})

async function mockBackend(page: Page) {
  await page.addInitScript((relId) => {
    sessionStorage.setItem(
      'coaching-relationship-state-store',
      JSON.stringify({ state: { currentCoachingRelationshipId: relId }, version: 1 })
    )
  }, RELATIONSHIP.id)
  await mockCommonApiRoutes(page, { relationships: [RELATIONSHIP], coachingSessions: [SESSION] })
  // Registered after the common routes so these win.
  await page.route('**/coaching_relationships/*', (route) => route.fulfill(json(RELATIONSHIP)))
  await page.route('**/coaching_relationships/*/activity', (route) =>
    route.fulfill(json({ user_id: RELATIONSHIP.coachee_id, last_active_at: LAST_ACTIVE }))
  )
  await page.route(
    (url) => url.pathname.endsWith(`/coaching_sessions/${SESSION_ID}`),
    (route) => (route.request().method() === 'GET' ? route.fulfill(json(SESSION)) : route.fallback())
  )
}

test.describe('Session header profile summary', () => {
  test.beforeEach(async ({ page, context }) => {
    await setupAuthentication(page, context)
  })

  test('the person pill opens a summary that closes on Escape', async ({ page }) => {
    await mockBackend(page)
    await page.clock.install({ time: NOW })
    await page.goto(`/coaching-sessions/${SESSION_ID}`)

    const pill = page.getByRole('button', { name: 'Jane Smith', exact: true })
    await pill.click()

    const summary = page.getByRole('dialog', { name: 'Jane Smith' })
    await expect(summary).toBeVisible()
    await expect(summary.getByText('Last seen')).toBeVisible()
    await expect(summary.getByText('2 hours ago')).toBeVisible()
    await expect(summary.getByText('Local time')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(summary).toBeHidden()
    await expect(pill).toBeFocused()
  })
})
