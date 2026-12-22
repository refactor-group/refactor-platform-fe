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

test.describe('Session header on a phone', { tag: '@phone' }, () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })

  test.beforeEach(async ({ page, context }) => {
    await setupAuthentication(page, context)
  })

  const fitsTheWidth = async (page: Page) =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)

  test('the ⋯, the person pill and the (i) open bottom sheets without overflow', async ({ page }) => {
    await mockBackend(page)
    await openSession(page)
    await expect(moreButton(page)).toBeEnabled()
    await fitsTheWidth(page)

    await moreButton(page).tap()
    const menu = page.getByRole('dialog', { name: 'More for this session' })
    const copy = menu.getByRole('button', { name: 'Copy session link' })
    await expect(copy).toBeVisible()
    expect((await copy.boundingBox())!.height).toBeGreaterThanOrEqual(48)
    await fitsTheWidth(page)
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()

    await page.getByRole('button', { name: 'Jane Smith' }).tap()
    const profile = page.getByRole('dialog', { name: 'Jane Smith' })
    await expect(profile.getByText('jane@example.com')).toBeVisible()
    await fitsTheWidth(page)
    await page.keyboard.press('Escape')
    await expect(profile).toBeHidden()

    await page.getByRole('button', { name: 'About Session time' }).tap()
    const info = page.getByRole('dialog', { name: 'Session time' })
    await expect(info.getByText('Times are shown in Chicago time.')).toBeVisible()
    await fitsTheWidth(page)
  })
})
