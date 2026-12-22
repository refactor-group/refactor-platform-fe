import { test, expect, type Page } from '@playwright/test'
import {
  setupAuthentication,
  mockCommonApiRoutes,
  MOCK_USER_ID,
  json,
  mockRelationship,
  sessionParticipants,
} from './helpers'

// Join, the transcript button and the ⋯ menu in the session header.

test.use({ timezoneId: 'America/Chicago', locale: 'en-US', viewport: { width: 1280, height: 800 } })

const SESSION_ID = 'session-header-controls-1'
const MEETING_URL = 'https://meet.google.com/abc-defg-hij'
const AS_COACH = mockRelationship('rel-header', { coach_id: MOCK_USER_ID })

// 9:00 to 10:00 AM in Chicago; the clock sits ten minutes before.
const SESSION = {
  id: SESSION_ID,
  coaching_relationship_id: AS_COACH.id,
  date: '2026-12-03T15:00:00',
  duration_minutes: 60,
  meeting_url: MEETING_URL,
  provider: 'google',
  created_at: '2026-01-01T12:00:00Z',
  updated_at: '2026-01-01T12:00:00Z',
}
const ENRICHED = { ...SESSION, relationship: AS_COACH, participants: sessionParticipants(AS_COACH) }

interface Backend {
  starts: number
  deleted: boolean
}

async function mockBackend(page: Page): Promise<Backend> {
  const backend: Backend = { starts: 0, deleted: false }
  await page.addInitScript((relId) => {
    sessionStorage.setItem(
      'coaching-relationship-state-store',
      JSON.stringify({ state: { currentCoachingRelationshipId: relId }, version: 1 })
    )
  }, AS_COACH.id)
  await mockCommonApiRoutes(page, { relationships: [AS_COACH], coachingSessions: [SESSION] })
  // Registered after the common routes so these win.
  await page.route('**/coaching_relationships/*', (route) => route.fulfill(json(AS_COACH)))
  await page.route('**/coaching_sessions/nearest**', (route) =>
    route.fulfill(json(backend.deleted ? [] : [ENRICHED]))
  )
  await page.route('**/coaching_sessions/*/transcriptions', (route) => route.fulfill(json(null)))
  await page.route('**/coaching_sessions/*/meeting_recording', (route) => {
    if (route.request().method() !== 'POST') return route.fulfill(json(null))
    backend.starts += 1
    return route.fulfill(
      json({
        id: 'recording-1',
        coaching_session_id: SESSION_ID,
        bot_id: 'bot-1',
        status: 'joining',
        end_reason: null,
        created_at: '2026-12-03T14:50:00Z',
        updated_at: '2026-12-03T14:50:00Z',
      })
    )
  })
  await page.route(
    (url) => url.pathname.endsWith(`/coaching_sessions/${SESSION_ID}`),
    (route) => {
      const method = route.request().method()
      if (method === 'DELETE') {
        backend.deleted = true
        return route.fulfill(json(SESSION))
      }
      if (backend.deleted) {
        return route.fulfill({
          status: 410,
          contentType: 'application/json',
          body: JSON.stringify({ details: { reason: 'cancelled' } }),
        })
      }
      return route.fulfill(json(SESSION))
    }
  )
  return backend
}

async function openSession(page: Page) {
  await page.clock.install({ time: '2026-12-03T14:50:00Z' })
  await page.goto(`/coaching-sessions/${SESSION_ID}`)
}

const moreButton = (page: Page) => page.getByRole('button', { name: 'More for this session' })

test.describe('Session header controls', () => {
  test.beforeEach(async ({ page, context }) => {
    await setupAuthentication(page, context)
  })

  test('the coach sees Copy, Reschedule and Cancel in the ⋯ menu, and keeping returns focus to it', async ({ page }) => {
    await mockBackend(page)
    await openSession(page)

    await moreButton(page).click()
    const menu = page.getByRole('menu')
    await expect(menu.getByRole('menuitem', { name: 'Copy session link' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Reschedule…' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Cancel session…' })).toBeVisible()

    await menu.getByRole('menuitem', { name: 'Cancel session…' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Keep session' }).click()
    await expect(moreButton(page)).toBeFocused()
  })

  test('Join opens the meeting and starts one recording', async ({ page }) => {
    const backend = await mockBackend(page)
    await page.context().route('https://meet.google.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' })
    )
    // Until the transcript read answers, Join asks before recording.
    const transcriptRead = page.waitForResponse('**/coaching_sessions/*/transcriptions')
    await openSession(page)
    await transcriptRead

    const popup = page.waitForEvent('popup')
    await page.getByRole('button', { name: 'Join on Google Meet' }).click()
    const meeting = await popup
    expect(meeting.url()).toContain('meet.google.com/abc-defg-hij')
    await expect.poll(() => backend.starts).toBe(1)
  })

  test('a confirmed cancel shows the cancelled state in place', async ({ page }) => {
    await mockBackend(page)
    await openSession(page)

    await moreButton(page).click()
    await page.getByRole('menuitem', { name: 'Cancel session…' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel session' }).click()

    await expect(page.getByText('This session was cancelled.')).toBeVisible()
    await expect(page.getByRole('timer')).toHaveText('Cancelled')
    await expect(page.getByRole('button', { name: 'Join on Google Meet' })).toHaveCount(0)
  })
})
