import { test, expect, type Page, type Route } from '@playwright/test'
import {
  setupAuthentication,
  mockCommonApiRoutes,
  mockRelationship,
  sessionParticipants,
  MOCK_USER_ID,
  json,
} from './helpers'

test.use({ timezoneId: 'America/Chicago', locale: 'en-US' })

const NOW = '2026-08-25T19:00:00Z' // 2:00 PM in Chicago
// The dashboard week grid asks /nearest around this week's Monday midnight for its back arrow.
const WEEK_EDGES = ['2026-08-24T05:00:00Z']

const PEOPLE = [
  ['rel-a', 'alex', 'Alex', 'Chen'],
  ['rel-d', 'daniel', 'Daniel', 'Wu'],
  ['rel-e', 'ehab', 'Ehab', 'Badawi'],
  ['rel-l', 'lena', 'Lena', 'Torres'],
  ['rel-p', 'priya', 'Priya', 'Raman'],
  ['rel-s', 'sarah', 'Sarah', 'Kim'],
] as const

const RELATIONSHIPS = PEOPLE.map(([id, coacheeId, first, last]) =>
  mockRelationship(
    id,
    { coach_id: MOCK_USER_ID, coachee_id: coacheeId },
    { coachee: { first_name: first, last_name: last } }
  )
)

const relationship = (id: string) => RELATIONSHIPS.find((rel) => rel.id === id)!

const session = (id: string, relId: string, date: string, title: string) => {
  const rel = relationship(relId)
  return {
    id,
    coaching_relationship_id: relId,
    date,
    duration_minutes: 60,
    title: null,
    display_title: title,
    coaching_session_series_id: null,
    created_at: '2026-08-01T00:00:00Z',
    updated_at: '2026-08-01T00:00:00Z',
    relationship: rel,
    participants: sessionParticipants(rel),
  }
}

const EHAB_TODAY = session('e7', 'rel-e', '2026-08-25T21:30:00', 'Delegating the hiring loop')
const DANIEL_KICKOFF = session('d1', 'rel-d', '2026-08-14T15:00:00', 'Kickoff')

// Newest first, as the endpoint returns them.
const NEAREST: Record<string, ReturnType<typeof session>[]> = {
  'rel-a': [
    session('a3', 'rel-a', '2026-09-02T15:00:00', 'Session 3'),
    session('a2', 'rel-a', '2026-08-12T15:00:00', 'Saying no to new clients'),
    session('a1', 'rel-a', '2026-08-05T15:00:00', 'Session 1'),
  ],
  'rel-d': [session('d2', 'rel-d', '2026-08-28T15:00:00', 'Session 2'), DANIEL_KICKOFF],
  'rel-l': [session('l1', 'rel-l', '2026-08-20T15:00:00', 'Pricing the retainer')],
  'rel-e': [
    session('e8', 'rel-e', '2026-09-01T15:00:00', 'Session 8'),
    EHAB_TODAY,
    session('e6', 'rel-e', '2026-08-18T15:00:00', 'Session 6'),
  ],
}

/** `relationshipId` is the raw `coaching_relationship_ids` value: one id for a person's window. */
type NearestRequest = { relationshipId: string; around: string; before: string; after: string }

type NearestHandler = (route: Route, relationshipId: string) => Promise<void>

// Every requested relationship's sessions, merged newest first like the endpoint.
const serveNearest: NearestHandler = (route, relationshipIds) =>
  route.fulfill(
    json(
      relationshipIds
        .split(',')
        .flatMap((id) => NEAREST[id] ?? [])
        .sort((a, b) => b.date.localeCompare(a.date))
    )
  )

/** Holds each person's requests until `release`, which resolves once every held one is fulfilled. */
function holdNearest(shouldHold: (relationshipId: string) => boolean = () => true) {
  const held = new Map<string, (() => Promise<void>)[]>()
  const handle: NearestHandler = (route, relationshipId) =>
    shouldHold(relationshipId)
      ? new Promise<void>((done) =>
          held.set(relationshipId, [
            ...(held.get(relationshipId) ?? []),
            () => serveNearest(route, relationshipId).then(done),
          ])
        )
      : serveNearest(route, relationshipId)
  const release = async (relationshipId: string) => {
    await expect.poll(() => held.has(relationshipId)).toBe(true)
    const serves = held.get(relationshipId)!
    held.delete(relationshipId)
    await Promise.all(serves.map((serve) => serve()))
  }
  return { handle, release }
}

/**
 * Swap `handle` to change how the selected person's `/nearest` window answers
 * from then on. The carousel's one-either-side requests land in `activity` and
 * are always served; the Your tasks cards' requests for fewer people land in `yourTasks`.
 */
type NearestControl = {
  requests: NearestRequest[]
  activity: NearestRequest[]
  yourTasks: NearestRequest[]
  weekEdges: string[]
  handle: NearestHandler
}

async function setup(page: Page, context: Parameters<typeof setupAuthentication>[1]) {
  const nearest: NearestControl = { requests: [], activity: [], yourTasks: [], weekEdges: [], handle: serveNearest }
  await page.clock.setFixedTime(NOW)
  await setupAuthentication(page, context)
  await mockCommonApiRoutes(page, { relationships: RELATIONSHIPS })
  // Registered after mockCommonApiRoutes so these win (routes match LIFO).
  await page.route(
    (url) => url.pathname === `/users/${MOCK_USER_ID}/coaching_sessions`,
    (route) => route.fulfill(json([EHAB_TODAY]))
  )
  await page.route(
    (url) => url.pathname === `/coaching_sessions/${DANIEL_KICKOFF.id}`,
    (route) => route.fulfill(json(DANIEL_KICKOFF))
  )
  await page.route('**/coaching_sessions/nearest**', (route) => {
    const params = new URL(route.request().url()).searchParams
    const relationshipId = params.get('coaching_relationship_ids') ?? ''
    const request = {
      relationshipId,
      around: params.get('around') ?? '',
      before: params.get('before') ?? '',
      after: params.get('after') ?? '',
    }
    if (WEEK_EDGES.includes(request.around)) {
      nearest.weekEdges.push(request.around)
      return serveNearest(route, relationshipId)
    }
    if (request.before === '1' && request.after === '1') {
      const everyone = relationshipId.split(',').length === PEOPLE.length
      ;(everyone ? nearest.activity : nearest.yourTasks).push(request)
      return serveNearest(route, relationshipId)
    }
    nearest.requests.push(request)
    return nearest.handle(route, relationshipId)
  })
  return nearest
}

const trigger = (page: Page) => page.locator('header').getByRole('button', { name: 'Open session menu', exact: true })
const menu = (page: Page) => page.getByRole('dialog', { name: 'Open session', exact: true })
const person = (page: Page, firstName: string) =>
  menu(page).locator('button[aria-pressed]').filter({ hasText: firstName })
const showInactive = (page: Page) => menu(page).getByRole('button', { name: /^Show \d+ inactive$/ })
// Ehab, whose session today is the soonest, is selected by default.
const EHAB_ROW = 'Session 6'
const EHAB_TODAY_WINDOW = { relationshipId: 'rel-e', around: EHAB_TODAY.date, before: '2', after: '3' }

async function openMenu(page: Page) {
  await trigger(page).click()
  await expect(menu(page)).toBeVisible()
}

test.describe('Open session menu', () => {
  let nearest: NearestControl
  let requests: NearestRequest[]

  test.beforeEach(async ({ page, context }) => {
    nearest = await setup(page, context)
    requests = nearest.requests
    await page.setViewportSize({ width: 1280, height: 800 })
  })

  test('shows the Today block and the soonest person by default', { tag: '@desktop' }, async ({ page }) => {
    await page.goto('/dashboard')
    await expect(trigger(page)).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(requests).toEqual([])
    expect(nearest.activity).toEqual([])
    expect([...new Set(nearest.weekEdges)].sort()).toEqual(WEEK_EDGES)
    await openMenu(page)

    const today = menu(page).locator('section').filter({ hasText: 'Today' }).first()
    await expect(today).toContainText('Ehab Badawi')
    await expect(today.getByRole('button', { name: /Ehab Badawi/ })).toContainText(/^4:30 PM/)
    await expect(today).toContainText('in 2 hr 30 min')
    await expect(today.getByRole('separator', { name: 'Now, 2:00 PM' })).toBeVisible()
    await expect(person(page, 'Ehab')).toHaveAttribute('aria-pressed', 'true')
    await expect(menu(page).getByText(EHAB_ROW)).toBeVisible()
    expect(requests).toEqual([EHAB_TODAY_WINDOW])
    expect(nearest.activity).toHaveLength(1)
    expect(nearest.activity[0].relationshipId.split(',').sort()).toEqual(PEOPLE.map(([id]) => id).sort())
    expect(nearest.activity.every((r) => r.around === NOW)).toBe(true)
  })

  test('orders people by their next session, with a when line', { tag: ['@desktop', '@chromium-only'] }, async ({ page }) => {
    await page.goto('/dashboard')
    await openMenu(page)

    await expect(menu(page).locator('button[aria-pressed]')).toHaveText([
      /Ehab4:30pm$/,
      /DanielFri$/,
      /AlexSep 2$/,
      /LenaLast Aug 20$/,
    ])
    await expect(person(page, 'Lena').getByText('Last', { exact: true })).toHaveClass('sr-only')
    await expect(showInactive(page)).toHaveText('+2InactiveShow')
    await expect(menu(page).getByRole('button', { name: 'Next people' })).toBeDisabled()
  })

  test('shows inactive people on demand, then hides them again on reopen', { tag: ['@desktop', '@chromium-only'] }, async ({ page }) => {
    await page.goto('/dashboard')
    await openMenu(page)

    const prev = menu(page).getByRole('button', { name: 'Previous people' })
    const next = menu(page).getByRole('button', { name: 'Next people' })
    await expect(person(page, 'Sarah')).toHaveCount(0)
    await showInactive(page).click()
    await expect(showInactive(page)).toHaveCount(0)

    await next.click()
    await expect(next).toBeDisabled()
    await expect(prev).toBeEnabled()
    const sarah = person(page, 'Sarah')
    await expect(sarah).toBeInViewport()
    await expect(sarah).toHaveText(/SarahNo sessions$/)
    await expect(sarah).toHaveCSS('opacity', '0.55')
    await sarah.click()
    await expect(sarah).toHaveAttribute('aria-pressed', 'true')
    await expect(menu(page)).toBeVisible()
    await expect(menu(page).getByText('No sessions with Sarah yet')).toBeVisible()

    await page.keyboard.press('Escape')
    await openMenu(page)
    await expect(showInactive(page)).toBeVisible()
    await expect(person(page, 'Sarah')).toHaveCount(0)
  })

  test('lists the window newest first', { tag: '@desktop' }, async ({ page }) => {
    await page.goto('/dashboard')
    await openMenu(page)
    await person(page, 'Alex').click()

    const titles = menu(page).getByText(/^(Session 1|Saying no to new clients|Session 3)$/)
    await expect(titles).toHaveText(['Session 3', 'Saying no to new clients', 'Session 1'])
  })

  test('picking a person re-requests their sessions', { tag: '@desktop' }, async ({ page }) => {
    await page.goto('/dashboard')
    await openMenu(page)
    await expect(menu(page).getByText(EHAB_ROW)).toBeVisible()

    await person(page, 'Daniel').click()

    await expect(menu(page).getByText('Kickoff')).toBeVisible()
    await expect(menu(page).getByText(EHAB_ROW)).toBeHidden()
    expect(requests.at(-1)).toEqual({ relationshipId: 'rel-d', around: NOW, before: '2', after: '2' })
  })

  test("today's person anchors on the today session", { tag: '@desktop' }, async ({ page }) => {
    await page.goto('/dashboard')
    await openMenu(page)

    await expect(menu(page).getByText('Session 8')).toBeVisible()
    expect(requests).toEqual([EHAB_TODAY_WINDOW])
  })

  test('hovering a dot shows exactly one tooltip', { tag: '@desktop' }, async ({ page }) => {
    await page.goto('/dashboard')
    await openMenu(page)

    await menu(page).getByRole('button', { name: 'Aug 18 · Session 6' }).hover()
    const tooltips = menu(page).locator('.bg-inverse')
    await expect(tooltips).toHaveCount(1)
    await expect(tooltips).toHaveText('Aug 18 · Session 6')
  })

  test('a row opens its session and confirms', { tag: '@desktop' }, async ({ page }) => {
    await page.goto('/dashboard')
    await openMenu(page)

    await menu(page).getByText(EHAB_ROW).click()

    await expect(page).toHaveURL(/\/coaching-sessions\/e6$/)
    await expect(menu(page)).toBeHidden()
    await expect(page.getByText('Opened Ehab · Aug 18 · Session 6')).toBeVisible()
  })

  test('on a session page the current row is marked', { tag: ['@desktop', '@chromium-only'] }, async ({ page }) => {
    await page.goto(`/coaching-sessions/${DANIEL_KICKOFF.id}`)
    await openMenu(page)

    await expect(person(page, 'Daniel')).toHaveAttribute('aria-pressed', 'true')
    const current = menu(page).locator('[aria-current="true"]')
    await expect(current).toContainText('Kickoff')
    await expect(current).toContainText('Current')
    await expect(menu(page).getByText('Current', { exact: true })).toHaveCount(1)
    expect(requests.filter((r) => r.relationshipId === 'rel-d')).toEqual([
      { relationshipId: 'rel-d', around: DANIEL_KICKOFF.date, before: '2', after: '3' },
    ])
  })

  test('Esc and an outside click close the menu', { tag: '@desktop' }, async ({ page }) => {
    await page.goto('/dashboard')
    await openMenu(page)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toBeHidden()

    await openMenu(page)
    await page.mouse.click(20, 400)
    await expect(menu(page)).toBeHidden()
  })

  for (const width of [320, 375]) {
    test(`stays inset at ${width}px without horizontal scroll`, { tag: '@phone' }, async ({ page }) => {
      await page.setViewportSize({ width, height: 812 })
      await page.goto('/dashboard')
      await openMenu(page)
      await expect(menu(page).getByText(EHAB_ROW)).toBeVisible()

      // toPass waits out the open animation's scale.
      await expect(async () => {
        const box = (await menu(page).boundingBox())!
        expect(box.x).toBeGreaterThanOrEqual(16 - 0.5)
        expect(box.x + box.width).toBeLessThanOrEqual(width - 16 + 0.5)
      }).toPass()
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
    })

    test(`fits a full page of people between the arrows at ${width}px`, { tag: '@phone' }, async ({ page }) => {
      await page.setViewportSize({ width, height: 812 })
      await page.goto('/dashboard')
      await openMenu(page)

      const prev = menu(page).getByRole('button', { name: 'Previous people' })
      const next = menu(page).getByRole('button', { name: 'Next people' })
      const cardsBetweenArrows = async () => {
        const left = (await prev.boundingBox())!
        const right = (await next.boundingBox())!
        const cards = menu(page).locator('button[aria-pressed]:not([inert])')
        await expect(cards.first()).toBeVisible()
        for (const card of await cards.all()) {
          const box = (await card.boundingBox())!
          expect(box.x).toBeGreaterThanOrEqual(left.x + left.width - 0.5)
          expect(box.x + box.width).toBeLessThanOrEqual(right.x + 0.5)
        }
        return cards.count()
      }

      await showInactive(page).click()
      await expect(async () => expect(await cardsBetweenArrows()).toBe(5)).toPass()
      await next.click()
      await expect(async () => expect(await cardsBetweenArrows()).toBeGreaterThan(0)).toPass()
    })
  }

  test('lines up with the trigger at 1280px', { tag: '@desktop' }, async ({ page }) => {
    await page.goto('/dashboard')
    await openMenu(page)
    await expect(menu(page).getByText(EHAB_ROW)).toBeVisible()

    const pill = (await trigger(page).boundingBox())!
    await expect(async () => {
      const box = (await menu(page).boundingBox())!
      expect(Math.abs(box.x + box.width - (pill.x + pill.width))).toBeLessThanOrEqual(1)
    }).toPass()
  })

  test('a failed request or server error shows no rows and offers Try again', { tag: ['@desktop', '@chromium-only'] }, async ({ page }) => {
    const error = menu(page).getByText("Couldn't load sessions")
    const tryAgain = menu(page).getByRole('button', { name: 'Try again' })
    const expectErrorWithNoRows = async () => {
      await expect(error).toBeVisible()
      await expect(tryAgain).toBeVisible()
      await expect(menu(page).getByText(/^(Upcoming|Previous)$/)).toHaveCount(0)
      await expect(menu(page).getByText(EHAB_ROW)).toBeHidden()
    }

    nearest.handle = (route) => route.abort('failed')
    await page.goto('/dashboard')
    await openMenu(page)
    await expectErrorWithNoRows()

    nearest.handle = serveNearest
    await tryAgain.click()
    await expect(menu(page).getByText(EHAB_ROW)).toBeVisible()
    await expect(error).toBeHidden()

    // A retry keeps the old error on screen, so the 500 gets a fresh person whose rows are cleared first.
    nearest.handle = (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'internal' }) })
    await person(page, 'Daniel').click()
    await expectErrorWithNoRows()
    await expect(menu(page).getByText('Kickoff')).toBeHidden()

    nearest.handle = serveNearest
    await tryAgain.click()
    await expect(menu(page).getByText('Kickoff')).toBeVisible()
    await expect(error).toBeHidden()
  })

  test('a slow response shows placeholder rows first', { tag: ['@desktop', '@chromium-only'] }, async ({ page }) => {
    const hold = holdNearest()
    nearest.handle = hold.handle
    await page.goto('/dashboard')
    await openMenu(page)

    await expect(menu(page).getByLabel('Loading sessions')).toBeVisible()
    await expect(menu(page).getByText(EHAB_ROW)).toBeHidden()
    await hold.release('rel-e')
    await expect(menu(page).getByText(EHAB_ROW)).toBeVisible()
    await expect(menu(page).getByLabel('Loading sessions')).toBeHidden()
  })

  test('a session page that fails to load falls back to now', { tag: ['@desktop', '@chromium-only'] }, async ({ page }) => {
    await page.route(
      (url) => url.pathname === '/coaching_sessions/missing',
      (route) => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'not_found' }) })
    )
    await page.goto('/coaching-sessions/missing')
    await openMenu(page)
    await expect(page).toHaveURL(/\/coaching-sessions\/missing$/)

    await expect(person(page, 'Ehab')).toHaveAttribute('aria-pressed', 'true')
    await expect(menu(page).getByText(EHAB_ROW)).toBeVisible()
    await expect(menu(page).getByLabel('Loading sessions')).toBeHidden()
    await expect(menu(page).getByText('Current', { exact: true })).toHaveCount(0)
    expect(requests).toEqual([EHAB_TODAY_WINDOW])
  })

  test('switching people keeps the list on screen until the next one loads', { tag: ['@desktop', '@chromium-only'] }, async ({ page }) => {
    const hold = holdNearest((relationshipId) => relationshipId === 'rel-d')
    nearest.handle = hold.handle
    await page.goto('/dashboard')
    await openMenu(page)
    await expect(menu(page).getByText(EHAB_ROW)).toBeVisible()

    // Flags any placeholder row while Daniel's sessions load.
    await page.evaluate(() => {
      const w = window as unknown as { sawPlaceholders: boolean }
      w.sawPlaceholders = false
      new MutationObserver(() => {
        if (document.querySelector('[role="dialog"] .animate-pulse')) w.sawPlaceholders = true
      }).observe(document.body, { childList: true, subtree: true })
    })
    await person(page, 'Daniel').click()

    await expect(menu(page).getByLabel('Loading sessions')).toHaveAttribute('inert', '')
    await expect(menu(page).getByText(EHAB_ROW)).toBeVisible()
    await hold.release('rel-d')
    await expect(menu(page).getByText('Kickoff')).toBeVisible()
    await expect(menu(page).getByText(EHAB_ROW)).toBeHidden()
    expect(await page.evaluate(() => (window as unknown as { sawPlaceholders: boolean }).sawPlaceholders)).toBe(false)
  })

  test('switching people quickly ends on the last one', { tag: '@desktop' }, async ({ page }) => {
    // Ehab's window is already cached, so only Daniel and Lena request.
    let holding = false
    const hold = holdNearest(() => holding)
    nearest.handle = hold.handle
    await page.goto('/dashboard')
    await openMenu(page)
    await expect(menu(page).getByText(EHAB_ROW)).toBeVisible()

    holding = true
    await person(page, 'Daniel').click()
    await person(page, 'Ehab').click()
    await person(page, 'Lena').click()
    await hold.release('rel-l')
    await expect(menu(page).getByText('Pricing the retainer')).toBeVisible()

    // Flags any later render of the slow person's rows.
    await page.evaluate(() => {
      const w = window as unknown as { sawSlowRows: boolean }
      w.sawSlowRows = false
      new MutationObserver(() => {
        const dialog = document.querySelector('[role="dialog"]')
        if (dialog?.textContent?.includes('Kickoff')) w.sawSlowRows = true
      }).observe(document.body, { childList: true, subtree: true, characterData: true })
    })
    const sawSlowRows = () => page.evaluate(() => (window as unknown as { sawSlowRows: boolean }).sawSlowRows)
    const danielFinished = page.waitForEvent(
      'requestfinished',
      (req) => new URL(req.url()).searchParams.get('coaching_relationship_ids') === 'rel-d'
    )
    await hold.release('rel-d')
    await danielFinished
    // Passes only once the flag has stayed false for the whole window after the page got Daniel's reply.
    const settleBy = Date.now() + 500
    await expect
      .poll(async () => ((await sawSlowRows()) ? 'saw Daniel' : Date.now() < settleBy ? 'settling' : 'held'), {
        intervals: [50],
      })
      .toBe('held')
    await expect(person(page, 'Lena')).toHaveAttribute('aria-pressed', 'true')
    await expect(menu(page).getByText('Pricing the retainer')).toBeVisible()
    await expect(menu(page).getByText('Kickoff')).toBeHidden()

    // Any refetch stays held, so Daniel's rows can only come from the late reply the page cached.
    await person(page, 'Daniel').click()
    await expect(menu(page).getByText('Kickoff')).toBeVisible()
  })
})
