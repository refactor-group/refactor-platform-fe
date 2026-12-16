import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { createHmac, randomUUID } from 'node:crypto'
import { createServer, type Server } from 'node:http'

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
const isLocalBackend = ['localhost', '127.0.0.1'].includes(new URL(BACKEND).hostname)

test.skip(
  !process.env.LIVE_E2E || !WEBHOOK_SECRET || !EMAIL || !PASSWORD || !isLocalBackend,
  'live end-to-end: set LIVE_E2E=1, RECALL_AI_WEBHOOK_SECRET, the PW_ORG_ADMIN_LOGIN_* creds and a local LIVE_BACKEND_URL'
)
test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1280, height: 800 } })

// Stands in for Recall. bot.done makes the backend read the bot back; "still in call" with no
// recordings leaves ours processing, with the end reason bot.call_ended wrote. Anything else gets a 500, which the stall sweep leaves
// alone (a 404 would fail other recordings in the dev DB).
const mockBots = new Set<string>()
let recallMock: Server
test.beforeAll(async () => {
  recallMock = createServer((req, res) => {
    const reply = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (req.method === 'POST' && req.url === '/api/v1/bot/') {
      const id = `bot-countdown-${randomUUID()}`
      mockBots.add(id)
      return reply(201, { id })
    }
    const botId = req.method === 'GET' ? req.url?.match(/^\/api\/v1\/bot\/([^/]+)\/$/)?.[1] : undefined
    if (botId && mockBots.has(botId)) {
      return reply(200, { id: botId, status_changes: [{ code: 'in_call_recording' }], recordings: [] })
    }
    reply(500, {})
  })
  await new Promise<void>((resolve) => recallMock.listen(MOCK_PORT, '127.0.0.1', resolve))
})
test.afterAll(() => recallMock.close())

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
  if (!mockBots.has(botId)) {
    await request.delete(url, { headers: API_HEADERS })
    throw new Error(`Bot ${botId} wasn't created at the mock: point RECALL_AI_BASE_URL at :${MOCK_PORT}`)
  }
  return botId
}

// Signs the way Recall's Svix does: v1 HMAC-SHA256 over "id.timestamp.body".
type BotStatus = { code: string; sub_code: string }

async function sendBotEvent(
  request: APIRequestContext,
  event: string,
  botId: string,
  status?: BotStatus
) {
  const data = status
    ? { data: { ...status, updated_at: new Date().toISOString() }, bot: { id: botId, metadata: {} } }
    : { bot: { id: botId } }
  const body = JSON.stringify({ event, data })
  const id = `msg_${randomUUID()}`
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const key = Buffer.from(WEBHOOK_SECRET.replace(/^whsec_/, ''), 'base64')
  const signature = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64')
  const response = await request.post(`${BACKEND}/webhooks/recall_ai`, {
    headers: {
      'content-type': 'application/json',
      'svix-id': id,
      'svix-timestamp': timestamp,
      'svix-signature': `v1,${signature}`,
    },
    data: body,
  })
  expect(response.status()).toBe(200)
}

// Recall's sub_codes. The backend dates everyone_left back by the bot's wait; host_ended not.
const EVERYONE_LEFT = 'timeout_exceeded_everyone_left'
const HOST_ENDED = 'call_ended_by_host'
const KICKED = 'bot_kicked_from_call'

async function joinThenBotLeaves(request: APIRequestContext, sessionId: string, subCode: string) {
  const botId = await startRecording(request, sessionId)
  await sendBotEvent(request, 'bot.in_call_recording', botId)
  await sendBotEvent(request, 'bot.call_ended', botId, { code: 'call_ended', sub_code: subCode })
  await sendBotEvent(request, 'bot.done', botId)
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
  await joinThenBotLeaves(page.request, sessionId, HOST_ENDED)

  await expect(timer(page)).toHaveText('Ended 1 min over')
  await expect(liveDot(page)).toHaveCount(0)
  await expect(fill(page)).toHaveClass(/\bbg-warning\b/)

  // One tick past: the page's clock can trail the backend's by a few ms.
  await page.clock.runFor(30 * MINUTE + 15_000)
  await expect(page.locator('p').filter({ hasText: 'Held on' })).toBeVisible()
  await expect(timer(page)).toHaveCount(0)
  await expect(fill(page)).toHaveCount(0)
})

test('freezes the countdown when everyone leaves the call early', async ({ page }) => {
  await login(page)
  sessionId = await createSession(page.request, Date.now() - 30 * MINUTE)
  await page.goto(`/coaching-sessions/${sessionId}`)
  await expect(timer(page)).toHaveText(/^\d+ min left$/)

  await joinThenBotLeaves(page.request, sessionId, EVERYONE_LEFT)

  await expect(timer(page)).toHaveText(/^Ended \d+ min early$/)
  await expect(liveDot(page)).toHaveCount(0)
  await expect(fill(page)).toHaveClass(/\bbg-brand\b/)
})

test('keeps counting down when the host removes the bot', async ({ page }) => {
  await login(page)
  sessionId = await createSession(page.request, Date.now() - 30 * MINUTE)
  await page.goto(`/coaching-sessions/${sessionId}`)
  await expect(timer(page)).toHaveText(/^\d+ min left$/)

  // The page must have read the removal before we check that nothing froze.
  const pageReadRemoval = page.waitForResponse(
    async (response) =>
      response.url().endsWith('/meeting_recording') &&
      (await response.text()).includes('"removed_by_host"')
  )
  await joinThenBotLeaves(page.request, sessionId, KICKED)
  await pageReadRemoval

  await expect(timer(page)).toHaveText(/^\d+ min left$/)
  await expect(liveDot(page)).toHaveCount(1)
})
