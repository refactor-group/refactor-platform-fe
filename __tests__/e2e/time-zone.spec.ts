import { test, expect, type Page, type Route } from '@playwright/test'
import {
  setupAuthentication,
  mockCommonApiRoutes,
  mockRelationship,
  sessionParticipants,
  MOCK_USER_ID,
  AUTH_STORE_STATE,
  json,
} from './helpers'

// The helpers' user has a Chicago profile.
const LISBON = 'Europe/Lisbon'
const LISBON_PAIR = `America/Chicago|${LISBON}`
const RELATIONSHIP = mockRelationship('rel-1', { coach_id: MOCK_USER_ID })

const session = (id: string, date: string) => ({
  id,
  coaching_relationship_id: RELATIONSHIP.id,
  date,
  duration_minutes: 50,
  title: null,
  coaching_session_series_id: null,
  created_at: '2026-08-01T12:00:00Z',
  updated_at: '2026-08-01T12:00:00Z',
  relationship: RELATIONSHIP,
  participants: sessionParticipants(RELATIONSHIP),
  topics: [],
})

// Tuesday, August 18 2026, 2:00 PM in Chicago.
const NOW = '2026-08-18T19:00:00Z'
// Tuesday 8:30 PM and Thursday 10:00 AM in Chicago, naive UTC as the backend sends them.
const TUESDAY = session('tuesday', '2026-08-19T01:30:00')
const THURSDAY = session('thursday', '2026-08-20T15:00:00')

const DESKTOP = { locale: 'en-US', viewport: { width: 1280, height: 900 } }
const PHONE = { timezoneId: LISBON, locale: 'en-US', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }

const SESSIONS_PATH = `/users/${MOCK_USER_ID}/coaching_sessions`
const isWeekSessions = (url: URL) => url.pathname === SESSIONS_PATH

const chip = (page: Page, city: string) => page.getByRole('button', { name: `Time zone: showing ${city} time` })
const anyChip = (page: Page) => page.getByRole('button', { name: /Time zone: showing/ })
const column = (page: Page, day: string) => page.getByRole('group', { name: day })
const card = (page: Page, id: string) => page.getByTestId(`session-card-${id}`)

/** Opens the dashboard on the mocked week; the clock stays fixed at NOW unless it was installed to run. */
async function openDashboard(page: Page, context: Parameters<typeof setupAuthentication>[1], fixClock = true) {
  if (fixClock) await page.clock.setFixedTime(NOW)
  await setupAuthentication(page, context)
  await mockCommonApiRoutes(page, { relationships: [RELATIONSHIP] })
  await page.route(isWeekSessions, (route) => route.fulfill(json([TUESDAY, THURSDAY])))
  await page.goto('/dashboard')
  await expect(card(page, 'tuesday')).toBeVisible()
}

/** Records the Chicago and `zone` pair as answered, unless a reload finds a stored choice. */
async function answerPair(page: Page, zone = LISBON) {
  await page.addInitScript(
    ({ userId, pair }) => {
      if (localStorage.getItem('timezone-display')) return
      const byUser = { [userId]: { override: null, answered: [pair] } }
      localStorage.setItem('timezone-display', JSON.stringify({ state: { byUser }, version: 1 }))
    },
    { userId: MOCK_USER_ID, pair: `America/Chicago|${zone}` }
  )
}

async function choose(page: Page, from: string, to: string) {
  await chip(page, from).click()
  await page.getByRole('menuitemradio', { name: new RegExp(`^${to} time`) }).click()
}

test.describe('Time zone chip, browser in Lisbon', () => {
  test.use({ ...DESKTOP, timezoneId: LISBON })

  test.beforeEach(async ({ page, context }) => {
    await answerPair(page)
    await openDashboard(page, context)
  })

  test('switches the week to Lisbon time and back', async ({ page }) => {
    await expect(chip(page, 'Chicago')).toHaveText('Showing Chicago time')
    await expect(column(page, 'Tuesday, August 18').getByTestId('session-card-tuesday')).toContainText('8:30 PM')

    await choose(page, 'Chicago', 'Lisbon')
    await expect(chip(page, 'Lisbon')).toHaveText('Showing Lisbon time')
    await expect(column(page, 'Wednesday, August 19').getByTestId('session-card-tuesday')).toContainText('2:30 AM')
    await expect(column(page, 'Thursday, August 20').getByTestId('session-card-thursday')).toContainText('4:00 PM')

    await page.reload()
    await expect(chip(page, 'Lisbon')).toBeVisible()
    await expect(column(page, 'Wednesday, August 19').getByTestId('session-card-tuesday')).toContainText('2:30 AM')

    await choose(page, 'Lisbon', 'Chicago')
    await expect(chip(page, 'Chicago')).toBeVisible()
    await expect(column(page, 'Tuesday, August 18').getByTestId('session-card-tuesday')).toContainText('8:30 PM')
  })

  test('keeps the week and the Next session card on screen, without a slide, while Lisbon loads', async ({ page }) => {
    const hold = { held: 0, released: false }
    await page.route(isWeekSessions, async (route: Route) => {
      const params = new URL(route.request().url()).searchParams
      if (params.get('tz') === LISBON && params.get('from_date') === '2026-08-17') {
        hold.held++
        await new Promise((resolve) => setTimeout(resolve, 500))
        hold.released = true
      }
      await route.fulfill(json([TUESDAY, THURSDAY]))
    })
    const nextSession = page.getByTestId('next-session-card')
    await expect(nextSession).toBeVisible()
    await expect(nextSession.locator('[aria-busy="true"]')).toHaveCount(0)
    await page.evaluate(() => {
      const seen: string[] = []
      ;(window as unknown as { flashes: string[] }).flashes = seen
      const check = () => {
        if (!document.querySelector('[data-testid="session-card-tuesday"]')) seen.push('card gone')
        const days = document.querySelector('[data-testid="week-days"]')
        if (!days || /animate-week-enter/.test(days.className)) seen.push('days slid or gone')
        const next = document.querySelector('[data-testid="next-session-card"]')
        if (!next || next.querySelector('[aria-busy="true"]')) seen.push('next session card loading or gone')
      }
      new MutationObserver(check).observe(document.body, { subtree: true, childList: true, attributes: true })
    })

    await choose(page, 'Chicago', 'Lisbon')
    await expect.poll(() => hold.held).toBeGreaterThan(0)
    await expect(card(page, 'tuesday')).toBeVisible()
    expect(hold.released).toBe(false)
    await expect.poll(() => hold.released, { timeout: 5000 }).toBe(true)
    await expect(column(page, 'Wednesday, August 19').getByTestId('session-card-tuesday')).toContainText('2:30 AM')
    expect(await page.evaluate(() => (window as unknown as { flashes: string[] }).flashes)).toEqual([])
  })
})

test.describe('User menu time zone row, browser in Lisbon', () => {
  test.use({ ...DESKTOP, timezoneId: LISBON })

  test('opens the profile with the zone field focused and Lisbon picked', async ({ page, context }) => {
    await answerPair(page)
    await openDashboard(page, context)
    await page.route(
      (url) => url.pathname.endsWith(`/users/${MOCK_USER_ID}`),
      (route) => route.fulfill(json(AUTH_STORE_STATE.state.userSession))
    )

    await page.getByRole('button', { name: 'Account menu' }).click()
    await expect(page.getByRole('menu').getByText('You are in Lisbon')).toBeVisible()
    await page.getByRole('menuitem', { name: 'Change in profile' }).click()

    await expect(page).toHaveURL(new RegExp(`/members/${MOCK_USER_ID}/profile$`))
    await expect(page.getByLabel('Time Zone')).toBeFocused()
    await expect(page.getByLabel('Time Zone')).toContainText('Lisbon')
  })
})

test.describe('notices a zone change while the page is open', () => {
  // Keep untagged: untagged tests run only on chromium, the one browser with the DevTools Protocol.
  test.use(DESKTOP)

  let setZone: (zone: string) => Promise<void>
  const dispatchFocus = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')))

  test.beforeEach(async ({ page, context }) => {
    const cdp = await page.context().newCDPSession(page)
    setZone = async (zone) => {
      await cdp.send('Emulation.setTimezoneOverride', { timezoneId: '' })
      await cdp.send('Emulation.setTimezoneOverride', { timezoneId: zone })
    }
    await setZone('America/Chicago')
    await page.clock.install({ time: NOW })
    await answerPair(page)
    await openDashboard(page, context, false)
    await expect(anyChip(page)).toHaveCount(0)
  })

  test('on focus', async ({ page }) => {
    await setZone(LISBON)
    await expect(anyChip(page)).toHaveCount(0)
    await dispatchFocus(page)
    await expect(chip(page, 'Chicago')).toBeVisible()
  })

})

test.describe('Time zone chip on a phone, browser in Lisbon', { tag: '@phone' }, () => {
  test.use(PHONE)
  test.beforeEach(({ page }) => answerPair(page))

  test('sits under the title and switches through the sheet', async ({ page, context }) => {
    await openDashboard(page, context)
    const title = (await page.getByRole('heading', { name: 'This week' }).boundingBox())!
    const range = (await page.getByText(/^Aug 17 – 23/).boundingBox())!
    const box = (await chip(page, 'Chicago').boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(range.y + range.height)
    expect(box.x).toBeCloseTo(title.x, 0)

    await chip(page, 'Chicago').tap()
    const sheet = page.getByRole('dialog', { name: 'Show times in' })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('radio', { name: /^Lisbon time/ }).tap()
    await expect(sheet).toBeHidden()
    await expect(chip(page, 'Lisbon')).toBeVisible()

    await page.getByRole('button', { name: 'Wednesday, August 19' }).tap()
    await expect(card(page, 'tuesday')).toContainText('2:30 AM')
  })

  test('keeps its tap area off the row below, and takes a tap just above the drawn chip', async ({ page, context }) => {
    await openDashboard(page, context)
    await page.getByRole('button', { name: 'All sessions' }).tap()
    await page.getByRole('group', { name: 'Filter by person' }).getByRole('button', { name: /^Jane Smith/ }).tap()
    const clear = page.getByRole('button', { name: 'Clear Jane Smith' })
    const target = (await clear.boundingBox())!
    const labelAt = (x: number, y: number) =>
      page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.getAttribute('aria-label'), { x, y })
    expect(await labelAt(target.x + target.width / 2, target.y + target.height / 2)).toBe('Clear Jane Smith')
    // Nothing on the filter's row, across the chip's width, lands on the chip.
    const row = (await clear.locator('xpath=ancestor::div[1]').boundingBox())!
    const zoneChip = (await chip(page, 'Chicago').boundingBox())!
    for (let x = zoneChip.x + 1; x < zoneChip.x + zoneChip.width; x += 10) {
      expect(await labelAt(x, row.y + 1)).not.toBe('Time zone: showing Chicago time')
    }

    const face = (await chip(page, 'Chicago').locator('[data-chip-face]').boundingBox())!
    // A mouse click, since a touch tap would be snapped to the nearest target.
    await page.mouse.click(face.x + face.width / 2, face.y - 8)
    await expect(page.getByRole('dialog', { name: 'Show times in' })).toBeVisible()
  })
})

const prompt = (page: Page) => page.getByRole('status').filter({ hasText: 'You seem to be on' })
const promptButton = (page: Page, name: string) => prompt(page).getByRole('button', { name })

const USE_LISBON = 'Use Lisbon time'
const KEEP_CHICAGO = 'Keep Chicago time'

async function expectPrompt(page: Page) {
  await expect(prompt(page).getByText('You seem to be on Lisbon time', { exact: true })).toBeVisible()
  await expect(promptButton(page, USE_LISBON)).toBeVisible()
  await expect(promptButton(page, KEEP_CHICAGO)).toBeVisible()
}

/** The answer is stored, and a reload keeps the chip on `city` with no prompt. */
async function expectAnsweredAfterReload(page: Page, city: string) {
  await expect.poll(() => page.evaluate(() => localStorage.getItem('timezone-display') ?? '')).toContain(LISBON_PAIR)
  await page.reload()
  await expect(chip(page, city)).toHaveText(`Showing ${city} time`)
  await expect(prompt(page)).toHaveCount(0)
}

test.describe('One-time time zone prompt, browser in Lisbon', () => {
  test.use({ ...DESKTOP, timezoneId: LISBON })

  test.beforeEach(async ({ page, context }) => {
    await openDashboard(page, context)
    await expectPrompt(page)
  })

  test('Use Lisbon time switches and never asks again', async ({ page }) => {
    await promptButton(page, USE_LISBON).click()
    await expect(prompt(page)).toHaveCount(0)
    await expect(chip(page, 'Lisbon')).toHaveText('Showing Lisbon time')
    await expectAnsweredAfterReload(page, 'Lisbon')
  })

  test('Keep Chicago time stays and never asks again', async ({ page }) => {
    await promptButton(page, KEEP_CHICAGO).click()
    await expect(prompt(page)).toHaveCount(0)
    await expect(chip(page, 'Chicago')).toHaveText('Showing Chicago time')
    await expectAnsweredAfterReload(page, 'Chicago')
  })
})

test.describe('One-time time zone prompt on a phone, browser in Lisbon', { tag: '@phone' }, () => {
  test.use(PHONE)

  test('fits the phone and switches to Lisbon', async ({ page, context }) => {
    await openDashboard(page, context)
    await expectPrompt(page)
    // The buttons take their own row, so the message keeps its full width.
    // Measured together: the toast is still sliding in, so separate reads catch it at different heights.
    const { messageBottom, buttonTop } = await prompt(page).evaluate((el, label) => {
      const message = [...el.querySelectorAll('span')].find((s) => s.textContent === 'You seem to be on Lisbon time')!
      const button = [...el.querySelectorAll('button')].find((b) => b.textContent === label)!
      return { messageBottom: message.getBoundingClientRect().bottom, buttonTop: button.getBoundingClientRect().top }
    }, USE_LISBON)
    expect(buttonTop).toBeGreaterThanOrEqual(messageBottom)
    await promptButton(page, USE_LISBON).tap()
    await expect(prompt(page)).toHaveCount(0)
    await expect(chip(page, 'Lisbon')).toBeVisible()
  })
})

const CHICAGO_WHEN = 'Today, Aug 18 at 8:30 PM'
const LISBON_WHEN = 'Scheduled for Aug 19 at 2:30 AM'

/** Opens the Tuesday session's page with the clock fixed at NOW. */
async function openSessionPage(page: Page, context: Parameters<typeof setupAuthentication>[1]) {
  await page.clock.setFixedTime(NOW)
  await setupAuthentication(page, context)
  await page.addInitScript((relId) => {
    sessionStorage.setItem(
      'coaching-relationship-state-store',
      JSON.stringify({ state: { currentCoachingRelationshipId: relId }, version: 1 })
    )
  }, RELATIONSHIP.id)
  await mockCommonApiRoutes(page, { relationships: [RELATIONSHIP], coachingSessions: [TUESDAY] })
  await page.route('**/coaching_relationships/*', (route) => route.fulfill(json(RELATIONSHIP)))
  await page.route(
    (url) => url.pathname.endsWith(`/coaching_sessions/${TUESDAY.id}`),
    (route) => (route.request().method() === 'GET' ? route.fulfill(json(TUESDAY)) : route.fallback())
  )
  await page.goto(`/coaching-sessions/${TUESDAY.id}`)
}

/** The vertical extent and right edge of the clock time's text ("at 8:30 PM"), without the chip. */
async function timeTextBox(page: Page, when: string) {
  return page.getByText(when).getByText(/^at /).evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el.firstChild as Node)
    const { top, bottom, right } = range.getBoundingClientRect()
    return { top, bottom, right }
  })
}

const face = (page: Page, city: string) => chip(page, city).locator('[data-chip-face]')

test.describe('Time zone chip on the session page, browser in Lisbon', () => {
  test.use({ ...DESKTOP, timezoneId: LISBON })
  test.beforeEach(({ page }) => answerPair(page))

  test('follows the time and switches it to Lisbon', async ({ page, context }) => {
    await openSessionPage(page, context)
    const time = page.getByText(CHICAGO_WHEN)
    await expect(time).toBeVisible()
    await expect(time.getByRole('button', { name: 'Time zone: showing Chicago time' })).toHaveText('Chicago time')

    await choose(page, 'Chicago', 'Lisbon')
    await expect(page.getByText(LISBON_WHEN)).toBeVisible()
    await expect(page.getByText(CHICAGO_WHEN)).toHaveCount(0)
    await expect(page.getByText(LISBON_WHEN).getByRole('button', { name: 'Time zone: showing Lisbon time' })).toBeVisible()
  })
})

test.describe('Time zone chip on the session page on a phone, browser in Lisbon', { tag: '@phone' }, () => {
  test.use(PHONE)
  test.beforeEach(({ page }) => answerPair(page))

  async function expectChipAfterTime(page: Page, when: string, city: string) {
    await expect(chip(page, city)).toBeVisible()
    const text = await timeTextBox(page, when)
    const box = (await face(page, city).boundingBox())!
    const middle = box.y + box.height / 2
    expect(middle).toBeGreaterThanOrEqual(text.top)
    expect(middle).toBeLessThanOrEqual(text.bottom)
    expect(box.x).toBeGreaterThan(text.right)
  }

  test('stays on the line with the time', async ({ page, context }) => {
    await openSessionPage(page, context)
    await expectChipAfterTime(page, CHICAGO_WHEN, 'Chicago')
  })

  test('stays with the time when the wording wraps', async ({ page, context }) => {
    await page.setViewportSize({ width: 360, height: 780 })
    await page.addInitScript((byUser) => {
      localStorage.setItem('timezone-display', JSON.stringify({ state: { byUser }, version: 1 }))
    }, { [MOCK_USER_ID]: { override: `America/Chicago|${LISBON}`, answered: [`America/Chicago|${LISBON}`] } })
    await openSessionPage(page, context)
    await expectChipAfterTime(page, LISBON_WHEN, 'Lisbon')
  })
})

const newSession = (page: Page) => page.getByRole('dialog', { name: 'New session' })
const timeLine = (page: Page) => newSession(page).getByText(/^Time/)

/** Opens New session and picks the one person, landing on the When step. */
async function openWhenStep(page: Page) {
  await page.getByRole('button', { name: 'Schedule session' }).click()
  await newSession(page).locator('button[aria-pressed]').first().click()
  await newSession(page).getByRole('button', { name: /^Next( step)?$/ }).click()
  await expect(newSession(page).getByLabel('Start time')).toBeVisible()
}

test.describe('Zone labels while the override is active, browser in Lisbon', () => {
  test.use({ ...DESKTOP, timezoneId: LISBON })

  test('label the next session card with the override, and the When step with the zone shown', async ({ page, context }) => {
    await answerPair(page)
    await openDashboard(page, context)
    const nextSession = page.getByTestId('next-session-card')

    await choose(page, 'Chicago', 'Lisbon')
    await expect(nextSession.getByText('Next session')).toContainText('Lisbon time')
    await openWhenStep(page)
    await expect(timeLine(page)).toContainText('Lisbon time')

    await page.keyboard.press('Escape')
    await expect(newSession(page)).toBeHidden()
    await choose(page, 'Lisbon', 'Chicago')
    await expect(nextSession.getByText('Next session')).toHaveText('Next session')
    await openWhenStep(page)
    await expect(timeLine(page)).toContainText('Your time zone')
  })
})

test.describe('Scheduling a repeat under the override, browser in Tokyo', () => {
  test.use({ ...DESKTOP, timezoneId: 'Asia/Tokyo' })

  test('sends a Tokyo Tuesday morning as the Monday it is in Chicago', async ({ page, context }) => {
    await answerPair(page, 'Asia/Tokyo')
    await openDashboard(page, context)
    await choose(page, 'Chicago', 'Tokyo')
    await page.route(
      (url) => url.pathname === '/coaching_session_series',
      (route) => route.abort()
    )

    await openWhenStep(page)
    await newSession(page).getByRole('button', { name: /^Tuesday, August 25/ }).click()
    await newSession(page).getByLabel('Start time').fill('09:00')
    await newSession(page).getByRole('button', { name: /^Next( step)?$/ }).click()
    await newSession(page).getByRole('button', { name: 'Weekly' }).click()
    await expect(newSession(page).getByText('Keeps its time in Chicago time')).toBeVisible()

    const create = page.waitForRequest((req) => req.method() === 'POST' && new URL(req.url()).pathname === '/coaching_session_series')
    await newSession(page).getByRole('button', { name: /^Schedule \d+ sessions$/ }).click()
    expect((await create).postDataJSON().recurrence.by_weekdays).toEqual(['Mon'])
  })
})

test.describe("The other person's time on the When step, browser in Chicago", () => {
  test.use({ ...DESKTOP, timezoneId: 'America/Chicago' })

  test('reads the picked time on their clock', async ({ page, context }) => {
    await page.clock.setFixedTime(NOW)
    await setupAuthentication(page, context)
    const inLondon = mockRelationship('rel-1', { coach_id: MOCK_USER_ID }, { coachee: { timezone: 'Europe/London' } })
    await mockCommonApiRoutes(page, { relationships: [inLondon] })
    await page.route(isWeekSessions, (route) => route.fulfill(json([TUESDAY, THURSDAY])))
    await page.goto('/dashboard')

    await openWhenStep(page)
    await newSession(page).getByRole('button', { name: /^Tuesday, August 25/ }).click()
    await newSession(page).getByLabel('Start time').fill('15:15')
    await expect(newSession(page).getByText('9:15 PM for Jane')).toBeVisible()
  })
})
