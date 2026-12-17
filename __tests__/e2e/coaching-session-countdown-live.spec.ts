import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { botJoined, botLeft, isLocalUrl, startRecallMock, SUB_CODE_FOR, type RecallMock } from './recall-sim'

/**
 * Live end-to-end: the countdown freezes when Recall reports that the call ended, and keeps
 * going when the bot left for another reason. Runs the real path the mocked spec can't:
 * signed bot.call_ended → recording `processing` with `ended_at` and `end_reason` →
 * `meeting_recording_updated` SSE → page refetch.
 *
 * Needs a backend with RECALL_AI_BASE_URL pointed at this spec's Recall mock (so no bot is
 * ever created at Recall) and session email off. Run it natively: the Docker runner passes
 * none of this env and can't reach the mock. Env:
 *   LIVE_E2E=1
 *   LIVE_BACKEND_URL      the backend the app under test calls (default http://localhost:4000)
 *   RECALL_MOCK_PORT      the port RECALL_AI_BASE_URL points at (default 4900)
 *   LIVE_RELATIONSHIP_ID  a relationship the login coaches (default: the dev DB's self-coaching one)
 *   RECALL_AI_WEBHOOK_SECRET, PW_ORG_ADMIN_LOGIN_EMAIL, PW_ORG_ADMIN_LOGIN_PASSWORD
 */

const BACKEND = process.env.LIVE_BACKEND_URL ?? 'http://localhost:4000'
const MOCK_PORT = Number(process.env.RECALL_MOCK_PORT ?? 4900)
const WEBHOOK_SECRET = process.env.RECALL_AI_WEBHOOK_SECRET ?? ''
const EMAIL = process.env.PW_ORG_ADMIN_LOGIN_EMAIL ?? ''
const PASSWORD = process.env.PW_ORG_ADMIN_LOGIN_PASSWORD ?? ''
// The login's relationship with itself as coachee, so no one else is involved.
const RELATIONSHIP_ID = process.env.LIVE_RELATIONSHIP_ID ?? '7adf81aa-23f4-4221-9f82-afb4a5f7512e'
const MEETING_URL = 'https://meet.google.com/abc-defg-hij'
const MINUTE = 60_000
const API_HEADERS = { 'X-Version': '1.0.0' }

// Never a shared backend: this spec writes sessions and signs webhooks.
const isLocalBackend = isLocalUrl(BACKEND)

test.skip(
  !process.env.LIVE_E2E || !WEBHOOK_SECRET || !EMAIL || !PASSWORD || !isLocalBackend,
  'live end-to-end: set LIVE_E2E=1, RECALL_AI_WEBHOOK_SECRET, the PW_ORG_ADMIN_LOGIN_* creds and a local LIVE_BACKEND_URL'
)
test.describe.configure({ mode: 'serial', timeout: 2 * MINUTE })
test.use({ viewport: { width: 1280, height: 800 } })

let recall: RecallMock
test.beforeAll(async () => {
  recall = await startRecallMock(MOCK_PORT)
})
test.afterAll(() => recall?.close())

const naiveUtc = (ms: number) => new Date(ms).toISOString().slice(0, 19)

async function login(page: Page) {
  await page.goto('/')
  await page.fill('#email', EMAIL)
  await page.fill('#password', PASSWORD)
  await page.click('button:has-text("Sign In with Email")')
  await page.waitForURL(/dashboard/, { timeout: 20_000 })
}

async function apiData<T>(response: Awaited<ReturnType<APIRequestContext['post']>>): Promise<T> {
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json()).data as T
}

async function createSession(request: APIRequestContext, startMs: number): Promise<string> {
  const session = await apiData<{ id: string }>(
    await request.post(`${BACKEND}/coaching_sessions`, {
      headers: API_HEADERS,
      data: {
        coaching_relationship_id: RELATIONSHIP_ID,
        date: naiveUtc(startMs),
        duration_minutes: 60,
        meeting_url: MEETING_URL,
      },
    })
  )
  return session.id
}

// The bot id lands once the backend has dispatched the bot (to the mock).
async function startRecording(request: APIRequestContext, sessionId: string): Promise<string> {
  const url = `${BACKEND}/coaching_sessions/${sessionId}/meeting_recording`
  await apiData(await request.post(url, { headers: API_HEADERS, data: { meeting_url: MEETING_URL } }))
  let botId = ''
  await expect
    .poll(async () => {
      botId = (await apiData<{ bot_id: string | null }>(await request.get(url, { headers: API_HEADERS }))).bot_id ?? ''
      return botId
    })
    .not.toBe('')
  if (!recall.has(botId)) {
    await request.delete(url, { headers: API_HEADERS })
    throw new Error(`Bot ${botId} wasn't created at the mock: point RECALL_AI_BASE_URL at :${MOCK_PORT}`)
  }
  return botId
}

// The backend dates everyone_left back by the bot's wait; host_ended not.
async function joinThenBotLeaves(
  request: APIRequestContext,
  sessionId: string,
  reason: Parameters<typeof botLeft>[3]
) {
  const botId = await startRecording(request, sessionId)
  await botJoined(BACKEND, WEBHOOK_SECRET, botId)
  await botLeft(BACKEND, WEBHOOK_SECRET, botId, reason)
}

const timer = (page: Page) => page.getByRole('timer')
const fill = (page: Page) => page.locator('[data-countdown-fill]')
const liveDot = (page: Page) => timer(page).locator('.animate-live-pulse')

let sessionId = ''
test.afterEach(async ({ page }) => {
  if (sessionId) await page.request.delete(`${BACKEND}/coaching_sessions/${sessionId}`, { headers: API_HEADERS })
  sessionId = ''
})

test('freezes the overtime when the host ends the call, then shows it held', async ({ page }) => {
  test.setTimeout(6 * MINUTE)
  await login(page)
  // The backend keeps whole minutes, so end on the minute after next: the page opens before it.
  const nextMinute = Math.ceil(Date.now() / MINUTE) * MINUTE
  sessionId = await createSession(page.request, nextMinute - 59 * MINUTE)
  // Installed at the real time, so the page's clock and the backend's agree until runFor.
  await page.clock.install({ time: Date.now() })
  await page.goto(`/coaching-sessions/${sessionId}`)
  await expect(timer(page)).toHaveText(/^(2 min|Under 1 min) left$/)

  // Real waiting: the backend stamps ended_at with its own clock.
  await expect(timer(page)).toHaveText('1 min over', { timeout: 3 * MINUTE })
  await joinThenBotLeaves(page.request, sessionId, 'host_ended')

  await expect(timer(page)).toHaveText('Ended 1 min over')
  await expect(liveDot(page)).toHaveCount(0)
  await expect(fill(page)).toHaveClass(/\bbg-warning\b/)

  // One tick past: the page's clock can trail the backend's by a few ms.
  await page.clock.runFor(30 * MINUTE + 15_000)
  await expect(page.locator('p').filter({ hasText: 'Held on' })).toBeVisible()
  await expect(timer(page)).toHaveCount(0)
  await expect(fill(page)).toHaveCount(0)
})

// Every reason the bot can leave for: only the call itself ending freezes the countdown.
const FREEZES = new Set(['everyone_left', 'host_ended'])
const REASONS = [...Object.keys(SUB_CODE_FOR), 'stopped'] as Array<keyof typeof SUB_CODE_FOR | 'stopped'>

for (const reason of REASONS) {
  test(`${FREEZES.has(reason) ? 'freezes' : 'keeps counting'} when the bot leaves: ${reason}`, async ({ page }) => {
    await login(page)
    sessionId = await createSession(page.request, Date.now() - 30 * MINUTE)
    await page.goto(`/coaching-sessions/${sessionId}`)
    await expect(timer(page)).toHaveText(/^\d+ min left$/)

    // The page must have read the reason before we check what it shows.
    const pageReadReason = page.waitForResponse(
      async (response) =>
        response.url().endsWith('/meeting_recording') &&
        (await response.text()).includes(`"end_reason":"${reason}"`)
    )
    const botId = await startRecording(page.request, sessionId)
    await botJoined(BACKEND, WEBHOOK_SECRET, botId)
    if (reason === 'stopped') {
      await page.request.delete(`${BACKEND}/coaching_sessions/${sessionId}/meeting_recording`, {
        headers: API_HEADERS,
      })
    } else {
      await botLeft(BACKEND, WEBHOOK_SECRET, botId, reason)
    }
    await pageReadReason

    if (FREEZES.has(reason)) {
      await expect(timer(page)).toHaveText(/^Ended \d+ min early$/)
      await expect(liveDot(page)).toHaveCount(0)
      await expect(fill(page)).toHaveClass(/\bbg-brand\b/)
    } else {
      await expect(timer(page)).toHaveText(/^\d+ min left$/)
      await expect(liveDot(page)).toHaveCount(1)
    }
  })
}
