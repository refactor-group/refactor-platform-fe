import { test, expect, type Page, type BrowserContext, type Request } from '@playwright/test'
import {
  setupAuthentication,
  mockCommonApiRoutes,
  sessionParticipants,
  MOCK_USER_ID,
  json,
  relationship,
} from './helpers'

test.use({ timezoneId: 'America/Chicago', locale: 'en-US' })

type Relationship = ReturnType<typeof relationship>

const EHAB = relationship('rel-ehab', 'user-ehab', 'Ehab Haddad')
const PRIYA = relationship('rel-priya', 'user-priya', 'Priya Shah')

// Tue 2026-08-18 14:00 in Chicago.
const NOW = '2026-08-18T19:00:00Z'
const VIEWED_AT = '2026-08-17T15:00:00Z'

interface SessionSeed {
  id: string
  date: string
  rel: Relationship
}
const EHAB_TODAY: SessionSeed = { id: 'ehab-today', date: '2026-08-18T19:30:00', rel: EHAB }
const EHAB_PREV: SessionSeed = { id: 'ehab-prev', date: '2026-08-11T19:30:00', rel: EHAB }
const PRIYA_TODAY: SessionSeed = { id: 'priya-today', date: '2026-08-18T21:30:00', rel: PRIYA }
const PRIYA_PREV: SessionSeed = { id: 'priya-prev', date: '2026-08-11T21:30:00', rel: PRIYA }
const SESSIONS = [EHAB_PREV, PRIYA_PREV, EHAB_TODAY, PRIYA_TODAY]

const topic = (id: string, sessionId: string, userId: string, body: string, createdAt: string) => ({
  id,
  coaching_session_id: sessionId,
  user_id: userId,
  body,
  status: 'Open',
  moved_from_session_id: null,
  created_at: createdAt,
  updated_at: createdAt,
})
type Topic = ReturnType<typeof topic>

const action = (
  id: string,
  sessionId: string,
  body: string,
  dueBy: string,
  goalId: string | null = null,
  assigneeIds: string[] = [MOCK_USER_ID]
) => ({
  id,
  coaching_session_id: sessionId,
  goal_id: goalId,
  body,
  user_id: MOCK_USER_ID,
  status: 'NotStarted',
  status_changed_at: '2026-08-11T20:30:00Z',
  due_by: dueBy,
  created_at: '2026-08-11T20:30:00Z',
  updated_at: '2026-08-11T20:30:00Z',
  assignee_ids: assigneeIds,
})
type Action = ReturnType<typeof action>

const A1 = 'Send the onboarding doc'
const A2 = 'Draft the Q3 plan'
const P1 = 'Share interview notes'

const GOAL = {
  id: 'goal-1',
  coaching_relationship_id: EHAB.id,
  created_in_session_id: null,
  user_id: 'user-ehab',
  title: 'Grow the team',
  body: null,
  status: 'InProgress',
  status_changed_at: '2026-08-01T12:00:00Z',
  completed_at: null,
  target_date: null,
  created_at: '2026-08-01T12:00:00Z',
  updated_at: '2026-08-01T12:00:00Z',
}

interface Backend {
  topics: Map<string, Topic[]>
  viewedAt: Map<string, string>
  actions: Map<string, Action>
  /** While true, every PUT to an action answers 500. */
  failPut: { value: boolean }
  puts: { id: string; body: Record<string, unknown> }[]
  writes: string[]
}

function seedBackend(): Backend {
  return {
    topics: new Map([
      [EHAB_TODAY.id, [topic('t-ehab', EHAB_TODAY.id, 'user-ehab', 'Team changes', '2026-08-17T18:00:00Z')]],
      [PRIYA_TODAY.id, []],
    ]),
    viewedAt: new Map([
      [EHAB_TODAY.id, VIEWED_AT],
      [PRIYA_TODAY.id, VIEWED_AT],
    ]),
    actions: new Map(
      [
        action('a1', EHAB_PREV.id, A1, '2026-08-14T17:00:00Z', GOAL.id, [MOCK_USER_ID, 'user-ehab']),
        action('a2', EHAB_PREV.id, A2, '2026-08-18T17:00:00Z'),
        action('p1', PRIYA_PREV.id, P1, '2026-08-18T17:00:00Z'),
      ].map((a) => [a.id, a])
    ),
    failPut: { value: false },
    puts: [],
    writes: [],
  }
}

function sessionJson(seed: SessionSeed, backend: Backend) {
  return {
    id: seed.id,
    coaching_relationship_id: seed.rel.id,
    date: seed.date,
    duration_minutes: 50,
    title: null,
    coaching_session_series_id: null,
    series: null,
    created_at: '2026-08-01T12:00:00Z',
    updated_at: '2026-08-01T12:00:00Z',
    relationship: seed.rel,
    participants: sessionParticipants(seed.rel),
    topics: backend.topics.get(seed.id) ?? [],
    goals: [],
    viewer_last_viewed_at: backend.viewedAt.get(seed.id) ?? null,
  }
}

/** Like the backend, `assignee` keeps only actions assigned to that user. */
function actionsByRelationship(backend: Backend, assignee: string | null) {
  const all = [...backend.actions.values()].filter((a) => assignee === null || a.assignee_ids.includes(assignee))
  const of = (prev: SessionSeed) => all.filter((a) => a.coaching_session_id === prev.id)
  return { actions_by_relationship: { [EHAB.id]: of(EHAB_PREV), [PRIYA.id]: of(PRIYA_PREV) } }
}

const TOPICS_PATH = /^\/coaching_sessions\/([^/]+)\/topics$/
const VIEW_PATH = /^\/coaching_sessions\/([^/]+)\/view$/
const SESSION_PATH = /^\/coaching_sessions\/([^/]+)$/
const ACTION_PATH = /^\/actions\/([^/]+)$/

async function mockBackend(page: Page, backend: Backend, sessions = SESSIONS) {
  await page.route(
    (url) => url.pathname === `/users/${MOCK_USER_ID}/coaching_sessions`,
    (route) => {
      const params = new URL(route.request().url()).searchParams
      const from = params.get('from_date') ?? ''
      const to = params.get('to_date') ?? ''
      const inRange = sessions.filter((s) => from <= s.date.slice(0, 10) && s.date.slice(0, 10) <= to)
      return route.fulfill(json(inRange.map((s) => sessionJson(s, backend))))
    }
  )
  await page.route(
    (url) => url.pathname === `/users/${MOCK_USER_ID}/coaching_sessions/nearest`,
    (route) => route.fulfill(json([EHAB_PREV, PRIYA_PREV].map((s) => sessionJson(s, backend))))
  )
  await page.route(
    (url) => url.pathname === '/coaching_sessions',
    (route) => {
      const relId = new URL(route.request().url()).searchParams.get('coaching_relationship_id')
      const ofRelationship = sessions.filter((s) => s.rel.id === relId)
      return route.fulfill(json(ofRelationship.map((s) => {
        const { relationship: _r, participants: _p, ...plain } = sessionJson(s, backend)
        return plain
      })))
    }
  )
  await page.route(
    (url) => url.pathname === '/organizations/org-1/coaching_relationships/actions',
    (route) => route.fulfill(json(actionsByRelationship(backend, new URL(route.request().url()).searchParams.get('assignee'))))
  )
  await page.route(
    (url) => SESSION_PATH.test(url.pathname),
    (route) => {
      const id = SESSION_PATH.exec(new URL(route.request().url()).pathname)![1]
      const seed = sessions.find((s) => s.id === id)!
      const { relationship: _r, participants: _p, ...plain } = sessionJson(seed, backend)
      return route.fulfill(json(plain))
    }
  )
  await page.route(
    (url) => TOPICS_PATH.test(url.pathname),
    (route) => {
      const request = route.request()
      const sessionId = TOPICS_PATH.exec(new URL(request.url()).pathname)![1]
      const list = backend.topics.get(sessionId) ?? []
      if (request.method() !== 'POST') return route.fulfill(json(list))
      backend.writes.push(`POST ${new URL(request.url()).pathname} ${request.postDataJSON().body}`)
      const created = topic(`t-${list.length + 1}`, sessionId, MOCK_USER_ID, request.postDataJSON().body, NOW)
      backend.topics.set(sessionId, [...list, created])
      return route.fulfill(json(created))
    }
  )
  await page.route(
    (url) => VIEW_PATH.test(url.pathname),
    (route) => {
      const path = new URL(route.request().url()).pathname
      const sessionId = VIEW_PATH.exec(path)![1]
      backend.writes.push(`POST ${path}`)
      const previous = backend.viewedAt.get(sessionId) ?? null
      backend.viewedAt.set(sessionId, NOW)
      return route.fulfill(json({ previous_last_viewed_at: previous, last_viewed_at: NOW }))
    }
  )
  await page.route(
    (url) => url.pathname.endsWith('/goal_progress'),
    (route) => route.fulfill(json({ goal_progress: [] }))
  )
  await page.route(
    (url) => url.pathname === `/goals/${GOAL.id}`,
    (route) => route.fulfill(json(GOAL))
  )
  await page.route(
    (url) => ACTION_PATH.test(url.pathname),
    (route) => {
      const request = route.request()
      const id = ACTION_PATH.exec(new URL(request.url()).pathname)![1]
      if (request.method() !== 'PUT') return route.fulfill(json(backend.actions.get(id)))
      const body = request.postDataJSON()
      backend.puts.push({ id, body })
      if (backend.failPut.value) return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' })
      const updated = { ...backend.actions.get(id)!, status: body.status, assignee_ids: body.assignee_ids }
      backend.actions.set(id, updated)
      return route.fulfill(json(updated))
    }
  )
}

async function open(page: Page, context: BrowserContext): Promise<Backend> {
  await page.clock.install({ time: new Date(NOW) })
  await setupAuthentication(page, context)
  await mockCommonApiRoutes(page, { relationships: [EHAB, PRIYA] })
  const backend = seedBackend()
  await mockBackend(page, backend)
  await page.goto('/dashboard')
  await expect(todayCard(page)).toContainText("5 due before today's sessions")
  return backend
}

const todayCard = (page: Page) => page.getByTestId('your-tasks-today-card')
const cardRow = (page: Page, name: string) => todayCard(page).getByRole('button', { name: new RegExp(`^\\w+ ${name} · `) })
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Your tasks' })
const stepHeading = (page: Page) => dialog(page).locator('[data-step-heading]')
const confirm = (page: Page, name: string) => dialog(page).getByRole('button', { name, exact: true })
const toast = (page: Page) => page.locator('[data-sonner-toast]')
const COMPLETED_HINT = 'Completed. Change the status to reopen it.'

async function openFromEhab(page: Page) {
  await cardRow(page, 'Ehab').click()
  await expect(stepHeading(page)).toHaveText("Review Ehab's 1 topic")
}

async function goTo(page: Page, title: string) {
  for (let i = 0; i < 5; i++) {
    if ((await stepHeading(page).textContent()) === title) return
    await dialog(page).getByRole('button', { name: 'Next step' }).click()
  }
  await expect(stepHeading(page)).toHaveText(title)
}

const puts = (backend: Backend, id: string) => backend.puts.filter((put) => put.id === id)

async function finishEveryStep(page: Page) {
  const steps = [
    { title: "Review Ehab's 1 topic", lead: 'Mark prepared' },
    { title: A1, lead: 'Mark completed' },
    { title: A2, lead: 'Mark completed' },
    { title: 'Add topics for Priya', lead: 'Mark prepared' },
    { title: P1, lead: 'Mark completed' },
  ]
  for (const step of steps) {
    await expect(stepHeading(page)).toHaveText(step.title)
    if (step.title.startsWith('Add topics')) await dialog(page).getByPlaceholder('Add a topic…').fill('Hiring plan')
    await confirm(page, step.lead).click()
    await page.clock.runFor(600)
  }
  await expect(confirm(page, 'Close').filter({ hasText: 'Close' })).toBeVisible()
}

test.describe('Your tasks cards and dialog', () => {
  test('card to dialog', async ({ page, context, isMobile }) => {
    await open(page, context)
    await expect(cardRow(page, 'Ehab')).toBeVisible()
    await expect(cardRow(page, 'Priya')).toBeVisible()

    await openFromEhab(page)
    await expect(dialog(page).getByText('1 of 5', { exact: true })).toBeVisible()
    if (isMobile) {
      await expect(dialog(page).getByText('Your tasks', { exact: true })).toBeVisible()
    } else {
      await expect(dialog(page).getByText('Ehab · 2:30 PM')).toBeVisible()
      await expect(dialog(page).getByText('Priya · 4:30 PM')).toBeVisible()
      await expect(dialog(page).getByRole('button', { name: 'Review 1 topic' })).toHaveAttribute('aria-current', 'step')
    }
  })

  test('Mark completed, then advance', async ({ page, context }) => {
    const backend = await open(page, context)
    await openFromEhab(page)
    await goTo(page, A1)

    const put = page.waitForRequest((r: Request) => r.method() === 'PUT' && r.url().endsWith('/actions/a1'))
    await confirm(page, 'Mark completed').click()
    expect((await put).postDataJSON()).toMatchObject({ id: 'a1', status: 'Completed' })
    await expect(dialog(page).getByText(COMPLETED_HINT)).toBeVisible()

    await page.clock.runFor(600)
    await expect(stepHeading(page)).toHaveText(A2)
    expect(puts(backend, 'a1')).toHaveLength(1)
  })

  test('a failed save, then Try again', async ({ page, context }) => {
    const backend = await open(page, context)
    await openFromEhab(page)
    await goTo(page, A2)

    backend.failPut.value = true
    await confirm(page, 'Mark completed').click()
    await expect(toast(page).filter({ hasText: "Couldn't update the action" })).toBeVisible()
    await expect(confirm(page, 'Mark completed')).toBeVisible()
    await expect(stepHeading(page)).toHaveText(A2)

    backend.failPut.value = false
    await toast(page).locator('button', { hasText: 'Try again' }).click()
    await expect(dialog(page).getByText(COMPLETED_HINT)).toBeVisible()
    expect(puts(backend, 'a2')).toHaveLength(2)
    expect(puts(backend, 'a2')[1].body).toMatchObject({ status: 'Completed' })
  })

  test('remove yourself from an action, then add yourself back', async ({ page, context, isMobile }) => {
    await open(page, context)
    await openFromEhab(page)
    await goTo(page, A1)
    await expect(dialog(page).getByText('You and Ehab', { exact: true })).toBeVisible()

    await dialog(page).getByRole('button', { name: 'Assignees' }).click()
    const removed = page.waitForRequest((r: Request) => r.method() === 'PUT' && r.url().endsWith('/actions/a1'))
    const dropped = page.waitForResponse(
      async (r) => r.url().includes('/coaching_relationships/actions?') && !(await r.text()).includes('"a1"')
    )
    await page.getByRole('option', { name: 'Test User' }).click()
    expect((await removed).postDataJSON()).toMatchObject({ id: 'a1', assignee_ids: ['user-ehab'] })
    await dropped

    await expect(dialog(page).getByText('Reassigned to Ehab. Add yourself to reopen it.')).toBeVisible()
    await page.clock.runFor(600)
    await expect(stepHeading(page)).toHaveText(A1)
    if (!isMobile) {
      await expect(dialog(page).locator('button[aria-current="step"] [data-step-mark="done"]')).toBeVisible()
    }

    const readded = page.waitForRequest((r: Request) => r.method() === 'PUT' && r.url().endsWith('/actions/a1'))
    await page.getByRole('option', { name: 'Test User' }).click()
    expect((await readded).postDataJSON()).toMatchObject({ assignee_ids: ['user-ehab', MOCK_USER_ID] })
    await expect(confirm(page, 'Mark completed')).toBeVisible()
  })

  test('Mark prepared with a draft', async ({ page, context }) => {
    const backend = await open(page, context)
    await openFromEhab(page)
    await goTo(page, 'Add topics for Priya')

    await expect(confirm(page, 'Mark prepared')).toBeDisabled()
    await dialog(page).getByPlaceholder('Add a topic…').fill('Hiring plan')
    await expect(confirm(page, 'Mark prepared')).toBeEnabled()

    await confirm(page, 'Mark prepared').click()
    await expect(dialog(page).getByText('Prepared.', { exact: true })).toBeVisible()
    await expect
      .poll(() => backend.writes)
      .toEqual([
        `POST /coaching_sessions/${PRIYA_TODAY.id}/topics Hiring plan`,
        `POST /coaching_sessions/${PRIYA_TODAY.id}/view`,
      ])
  })

  test('close, then the rows settle', async ({ page, context }) => {
    await open(page, context)
    await openFromEhab(page)
    await finishEveryStep(page)

    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()
    await expect(todayCard(page).getByText('Done', { exact: true })).toHaveCount(2)
    await expect(todayCard(page).getByText('Ready', { exact: true })).toHaveCount(2)

    await page.clock.runFor(1800)
    await expect(todayCard(page).getByText('Nothing due today')).toBeVisible()
    await expect(todayCard(page).getByText('Done', { exact: true })).toHaveCount(0)
  })

  test('with reduced motion, the rows go without the settle', async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, context)
    await openFromEhab(page)
    await finishEveryStep(page)

    await page.evaluate(() => {
      const card = document.querySelector('[data-testid="your-tasks-today-card"]')!
      const w = window as unknown as { settled: boolean }
      w.settled = false
      new MutationObserver(() => {
        if (card.querySelector('.animate-row-settle')) w.settled = true
      }).observe(card, { subtree: true, childList: true })
    })
    await page.keyboard.press('Escape')
    await expect(todayCard(page).getByText('Nothing due today')).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { settled: boolean }).settled)).toBe(false)
  })

  test('phone footer', async ({ page, context, isMobile }) => {
    test.skip(!isMobile, 'Mobile Chrome only.')
    await open(page, context)
    await openFromEhab(page)

    const [prev, lead, next] = await Promise.all(
      [
        dialog(page).getByRole('button', { name: 'Previous step' }),
        confirm(page, 'Mark prepared'),
        dialog(page).getByRole('button', { name: 'Next step' }),
      ].map(async (target) => (await target.boundingBox())!)
    )
    expect(Math.abs(prev.y + prev.height / 2 - (lead.y + lead.height / 2))).toBeLessThanOrEqual(1)
    expect(Math.abs(lead.x - (prev.x + prev.width + 12))).toBeLessThanOrEqual(1)
    expect(Math.abs(next.x - (lead.x + lead.width + 12))).toBeLessThanOrEqual(1)

    const overflow = await page.evaluate(() =>
      [document.documentElement, document.querySelector('[role="dialog"]')!].map((el) => el.scrollWidth - el.clientWidth)
    )
    for (const extra of overflow) expect(extra).toBeLessThanOrEqual(0)
  })
})

const PRIYA_NOW: SessionSeed = { id: 'priya-now', date: '2026-08-18T18:40:00', rel: PRIYA }
const PRIYA_NEXT_WEEK: SessionSeed = { id: 'priya-next-week', date: '2026-08-24T15:00:00', rel: PRIYA }
const EHAB_READY: SessionSeed = { id: 'ehab-ready', date: '2026-08-20T15:00:00', rel: EHAB }

test.describe('Week grid Prepare pill', () => {
  const sessionCard = (page: Page, seed: SessionSeed) => page.getByTestId(`session-card-${seed.id}`)
  const prepareDialog = (page: Page) => page.getByRole('dialog', { name: 'Prepare' })

  async function openGrid(page: Page, context: BrowserContext) {
    await page.clock.install({ time: new Date(NOW) })
    await setupAuthentication(page, context)
    await mockCommonApiRoutes(page, { relationships: [EHAB, PRIYA] })
    const backend = seedBackend()
    backend.topics.set(EHAB_READY.id, [topic('t-ready', EHAB_READY.id, 'user-ehab', 'Hiring', '2026-08-16T18:00:00Z')])
    backend.viewedAt.set(EHAB_READY.id, VIEWED_AT)
    await mockBackend(page, backend, [...SESSIONS, PRIYA_NOW, PRIYA_NEXT_WEEK, EHAB_READY])
    await page.goto('/dashboard')
    await expect(sessionCard(page, PRIYA_TODAY)).toBeVisible()
  }

  async function expectOneStepDialog(page: Page) {
    await expect(prepareDialog(page)).toBeVisible()
    await expect(prepareDialog(page).getByText('1 of 1', { exact: true })).toBeVisible()
    await expect(prepareDialog(page).getByRole('button', { name: 'Previous step' })).toBeDisabled()
    await expect(prepareDialog(page).getByRole('button', { name: 'Next step' })).toBeDisabled()
    await expect(prepareDialog(page).locator('[data-step-heading]')).toHaveText('Add topics for Priya')
  }

  test("an upcoming session opens on its topics step, then lists that session's actions due", async ({ page, context, isMobile }) => {
    await openGrid(page, context)
    await sessionCard(page, PRIYA_TODAY).getByRole('button', { name: 'Prepare for Priya Shah' }).click()
    const dialog = prepareDialog(page)
    await expect(dialog.locator('[data-step-heading]')).toHaveText('Add topics for Priya')
    await expect(dialog.getByText('1 of 2', { exact: true })).toBeVisible()
    if (!isMobile) {
      const rows = dialog.getByRole('list', { name: 'Steps' }).getByRole('listitem')
      await expect(rows).toHaveCount(2)
      await expect(rows).toContainText(['Add topics', P1])
    }
    await expect(dialog.getByRole('button', { name: 'Previous step' })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Next step' }).click()
    await expect(dialog.locator('[data-step-heading]')).toHaveText(P1)
    await expect(dialog.getByText('2 of 2', { exact: true })).toBeVisible()
    await expect(dialog.getByText(/^Due before /)).toBeVisible()
  })

  test('a Ready upcoming session opens the one-step dialog to add more topics', async ({ page, context, isMobile }) => {
    await openGrid(page, context)
    if (isMobile) await page.getByRole('button', { name: 'Thursday, August 20' }).click()
    await sessionCard(page, EHAB_READY).getByRole('button', { name: 'Ready for Ehab Haddad' }).click()
    const dialog = prepareDialog(page)
    await expect(dialog.locator('[data-step-heading]')).toHaveText('Prepare for Ehab')
    await expect(dialog.getByText('1 of 1', { exact: true })).toBeVisible()
    if (!isMobile) await expect(dialog.getByRole('list', { name: 'Steps' }).locator('[data-step-mark="done"]')).toHaveCount(1)
    await expect(dialog.getByPlaceholder('Add a topic…')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Close', exact: true }).filter({ hasText: 'Close' })).toBeVisible()
  })

  test('a session under way opens the session page', async ({ page, context }) => {
    await openGrid(page, context)
    const prepare = sessionCard(page, PRIYA_NOW).getByRole('link', { name: 'Prepare for Priya Shah' })
    await expect(prepare).toHaveAttribute('href', `/coaching-sessions/${PRIYA_NOW.id}`)
    await prepare.click()
    await page.waitForURL(`**/coaching-sessions/${PRIYA_NOW.id}`)
  })

  test('next week, an upcoming session opens the one-step dialog', async ({ page, context }) => {
    await openGrid(page, context)
    await page.getByRole('button', { name: 'Next week' }).click()
    await sessionCard(page, PRIYA_NEXT_WEEK).getByRole('button', { name: 'Prepare for Priya Shah' }).click()
    await expectOneStepDialog(page)
  })
})
