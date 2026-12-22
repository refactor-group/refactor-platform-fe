import { test, expect, type Locator, type Page, type Route } from '@playwright/test'
import {
  setupAuthentication,
  mockCommonApiRoutes,
  MOCK_USER_ID,
  SINGLE_RELATIONSHIP,
  mockRelationship,
} from './helpers'

// The state and time under the session title and the progress fill on the divider.

test.use({ timezoneId: 'America/Chicago', locale: 'en-US' })

const SESSION_ID = 'session-countdown-1'
const SESSION_PATH = `/coaching_sessions/${SESSION_ID}`
const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 360, height: 740 }

const BASE_RELATIONSHIP = SINGLE_RELATIONSHIP[0]
const AS_COACH = mockRelationship(BASE_RELATIONSHIP.id, { coach_id: MOCK_USER_ID })

// 9:00 to 10:00 AM in Chicago.
const SESSION = {
  id: SESSION_ID,
  coaching_relationship_id: BASE_RELATIONSHIP.id,
  date: '2026-12-03T15:00:00Z',
  duration_minutes: 60,
  created_at: '2026-01-01T12:00:00Z',
  updated_at: '2026-01-01T12:00:00Z',
}

const START_TEXT = 'Today at 9:00 AM'
const UNTIL_TEXT = 'Until 10:00 AM'

const json = (data: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ status_code: 200, data }),
})

type SessionResponder = (route: Route) => Promise<void>

const recordingFor = (status: string, endedAt?: string, endReason?: string) => ({
  id: 'recording-countdown-1',
  coaching_session_id: SESSION_ID,
  bot_id: 'bot-1',
  status,
  ended_at: endedAt,
  end_reason: endReason ?? null,
  created_at: '2026-12-03T15:00:00Z',
  updated_at: '2026-12-03T15:00:00Z',
})

// The recording the page reads next; tests swap it to end the call.
let recording: ReturnType<typeof recordingFor> = recordingFor('recording')
test.beforeEach(() => {
  recording = recordingFor('recording')
})

// SSE refetches the recording in the app; a focus event takes the same refetch path.
async function refetchRecording(page: Page) {
  const refetched = page.waitForResponse((response) => response.url().endsWith('/meeting_recording'))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await refetched
}

const respondNow: SessionResponder = (route) => route.fulfill(json(SESSION))

async function mockBackend(page: Page, respond: SessionResponder = respondNow) {
  await page.addInitScript((relId) => {
    sessionStorage.setItem(
      'coaching-relationship-state-store',
      JSON.stringify({ state: { currentCoachingRelationshipId: relId }, version: 1 })
    )
  }, AS_COACH.id)
  await mockCommonApiRoutes(page, { relationships: [AS_COACH], coachingSessions: [SESSION] })
  // Registered after the common routes so these win.
  await page.route('**/coaching_relationships/*', (route) => route.fulfill(json(AS_COACH)))
  await page.route('**/coaching_sessions/*/meeting_recording', (route) =>
    route.fulfill(json(recording))
  )
  await page.route(
    (url) => url.pathname.endsWith(SESSION_PATH),
    (route) => (route.request().method() === 'GET' ? respond(route) : route.fallback())
  )
}

async function openSessionAt(page: Page, time: string) {
  await page.clock.install({ time })
  await page.goto(`/coaching-sessions/${SESSION_ID}`)
}

const timeText = (page: Page, text: string): Locator => page.getByText(text, { exact: true })

async function expectSummary(page: Page, sentence: string) {
  await page.getByRole('button', { name: 'About Session time' }).click()
  await expect(page.getByRole('dialog').filter({ hasText: 'Times are shown in' })).toContainText(sentence)
  await page.keyboard.press('Escape')
}
const timer = (page: Page): Locator => page.getByRole('timer')
const fill = (page: Page): Locator => page.locator('[data-countdown-fill]')

async function inlineWidth(locator: Locator): Promise<string> {
  return locator.evaluate((el) => (el as HTMLElement).style.width)
}

test.describe('Coaching session countdown', () => {
  test.use({ viewport: DESKTOP })

  test.beforeEach(async ({ page, context }) => {
    await setupAuthentication(page, context)
  })

  test('counts down to the start before the session begins', async ({ page }) => {
    await mockBackend(page)
    await openSessionAt(page, '2026-12-03T14:50:00Z')

    await expect(timer(page)).toHaveText('Starts in 10 min')
    await expect(timeText(page, START_TEXT)).toBeVisible()
    await expect(fill(page)).toHaveCount(0)
  })

  test('counts down while running and then counts up for someone who stayed', async ({
    page,
  }) => {
    await mockBackend(page)
    await openSessionAt(page, '2026-12-03T15:59:30Z')

    await expect(timer(page)).toHaveText('Live · 1 min left')
    await expect(timeText(page, UNTIL_TEXT)).toBeVisible()
    await expect(fill(page)).toHaveClass(/\bbg-brand\b/)
    const width = await inlineWidth(fill(page))
    expect(width).toMatch(/^[\d.]+%$/)
    const percent = parseFloat(width)
    expect(percent).toBeGreaterThan(90)
    expect(percent).toBeLessThan(100)

    await page.clock.runFor(45_000)
    await expect(timer(page)).toHaveText('Live · 1 min over')
    await expect(timer(page)).toHaveClass(/\btext-warning-text\b/)
    await expect(timer(page).locator('.animate-live-pulse')).toHaveCount(1)
    await expect(fill(page)).toHaveClass(/\bbg-warning\b/)
    expect(await inlineWidth(fill(page))).toBe('100%')
    await expect(timeText(page, UNTIL_TEXT)).toBeVisible()

    await page.clock.runFor(2 * 60_000)
    await expect(timer(page)).toHaveText('Live · 2 min over')
  })

  test('shows Ended and the start to someone who comes back after the end', async ({ page }) => {
    await mockBackend(page)
    await openSessionAt(page, '2026-12-03T15:59:30Z')
    await expect(timer(page)).toHaveText('Live · 1 min left')
    await page.clock.runFor(45_000)
    await expect(timer(page)).toHaveText('Live · 1 min over')

    await page.reload()

    await expect(timer(page)).toHaveText('Ended')
    await expect(timer(page).locator('.animate-live-pulse')).toHaveCount(0)
    await expect(timeText(page, START_TEXT)).toBeVisible()
    await expect(fill(page)).toHaveCount(0)
  })

  test('freezes the overtime when everyone leaves the call, then summarizes it in the info', async ({
    page,
  }) => {
    await mockBackend(page)
    await openSessionAt(page, '2026-12-03T15:59:30Z')
    await page.clock.runFor(12 * 60_000 + 45_000)
    await expect(timer(page)).toHaveText('Live · 12 min over')

    recording = recordingFor('processing', '2026-12-03T16:12:00Z', 'everyone_left')
    await refetchRecording(page)
    await expect(timer(page)).toHaveText('Ended')
    await expect(timeText(page, START_TEXT)).toBeVisible()
    await expect(timer(page).locator('.animate-live-pulse')).toHaveCount(0)
    await expect(fill(page)).toHaveClass(/\bbg-warning\b/)

    await page.clock.runFor(10 * 60_000)
    await expect(timer(page)).toHaveText('Ended')

    await page.clock.runFor(20 * 60_000)
    await expect(timer(page)).toHaveText('Ended')
    await expect(timeText(page, START_TEXT)).toBeVisible()
    await expect(fill(page)).toHaveCount(0)
    await expectSummary(
      page,
      'This session was held on Thursday, Dec 3, 9:00 to 10:00 AM. It was set for 60 minutes and ended 12 minutes over.'
    )
  })

  test('freezes the countdown when the call ends early', async ({ page }) => {
    recording = recordingFor('completed', '2026-12-03T15:20:00Z', 'host_ended')
    await mockBackend(page)
    await openSessionAt(page, '2026-12-03T15:30:00Z')

    await expect(timer(page)).toHaveText('Ended')
    await expect(timer(page)).toHaveClass(/\btext-ink-2\b/)
    await expect(timeText(page, START_TEXT)).toBeVisible()
    await expectSummary(page, 'It was set for 60 minutes and ended 40 minutes early.')
    await expect(fill(page)).toHaveClass(/\bbg-brand\b/)
    expect(parseFloat(await inlineWidth(fill(page)))).toBeCloseTo(100 / 3, 1)
  })

  test('keeps counting when the bot is removed but the call goes on', async ({ page }) => {
    await mockBackend(page)
    await openSessionAt(page, '2026-12-03T15:59:30Z')
    await page.clock.runFor(2 * 60_000 + 45_000)
    await expect(timer(page)).toHaveText('Live · 2 min over')

    recording = recordingFor('processing', '2026-12-03T16:02:00Z', 'removed_by_host')
    await refetchRecording(page)
    await page.clock.runFor(60_000)
    await expect(timer(page)).toHaveText('Live · 3 min over')
    await expect(timer(page).locator('.animate-live-pulse')).toHaveCount(1)
  })

  test('shows nothing until the session loads', async ({ page }) => {
    let release!: () => void
    const released = new Promise<void>((resolve) => (release = resolve))
    let requested!: () => void
    const sessionRequested = new Promise<void>((resolve) => (requested = resolve))
    await mockBackend(page, async (route) => {
      requested()
      await released
      await route.fulfill(json(SESSION))
    })
    await openSessionAt(page, '2026-12-03T15:30:00Z')
    await sessionRequested
    await expect(page.locator('[data-orientation="horizontal"]').first()).toBeAttached()

    await expect(fill(page)).toHaveCount(0)
    await expect(timer(page)).toHaveCount(0)
    await page.clock.runFor(16_000)
    await expect(fill(page)).toHaveCount(0)
    await expect(timer(page)).toHaveCount(0)

    release()
    await expect(fill(page)).toHaveClass(/\bbg-brand\b/)
    await expect(timer(page)).toHaveText('Live · 30 min left')
  })

  test('lines the state up with the time', { tag: '@cross-browser' }, async ({ page }) => {
    await mockBackend(page)
    await openSessionAt(page, '2026-12-03T15:30:00Z')
    await expect(timer(page)).toHaveText('Live · 30 min left')

    const date = timeText(page, UNTIL_TEXT)
    const textCenter = (el: Element) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let node = walker.nextNode()
      while (node && !node.textContent?.trim()) node = walker.nextNode()
      if (!node) throw new Error('No text in element')
      const range = document.createRange()
      range.selectNodeContents(node)
      const { top, bottom } = range.getBoundingClientRect()
      return (top + bottom) / 2
    }
    const dateCenter = await date.evaluate(textCenter)
    const timerCenter = await timer(page).evaluate(textCenter)
    expect(Math.abs(dateCenter - timerCenter)).toBeLessThanOrEqual(0.5)
  })
})

test.describe('Coaching session countdown on a phone', { tag: '@phone' }, () => {
  test.use({ viewport: PHONE })

  test.beforeEach(async ({ page, context }) => {
    await setupAuthentication(page, context)
  })

  test('puts the time on its own line below the state', async ({ page }) => {
    await mockBackend(page)
    await openSessionAt(page, '2026-12-03T15:30:00Z')

    await expect(timer(page)).toBeVisible()
    await expect(timer(page)).toHaveText('Live · 30 min left')

    const dots = page.getByText('·', { exact: true })
    await expect(dots).toHaveCount(1)
    await expect(dots).toBeHidden()

    const date = timeText(page, UNTIL_TEXT)
    const dateBox = await date.boundingBox()
    const timerBox = await timer(page).boundingBox()
    expect(dateBox).not.toBeNull()
    expect(timerBox).not.toBeNull()
    expect(dateBox!.y).toBeGreaterThan(timerBox!.y + timerBox!.height / 2)
  })
})
