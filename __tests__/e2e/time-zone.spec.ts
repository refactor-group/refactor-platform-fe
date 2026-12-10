import { test, expect, type Page, type Route } from '@playwright/test'
import {
  setupAuthentication,
  mockCommonApiRoutes,
  mockRelationship,
  sessionParticipants,
  MOCK_USER_ID,
  json,
} from './helpers'

// The helpers' user has a Chicago profile.
const LISBON = 'Europe/Lisbon'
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

async function choose(page: Page, from: string, to: string) {
  await chip(page, from).click()
  await page.getByRole('menuitemradio', { name: new RegExp(`^${to} time`) }).click()
}

test.describe('Time zone chip, browser in Lisbon', () => {
  test.use({ ...DESKTOP, timezoneId: LISBON })

  test.beforeEach(async ({ page, context }) => {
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
        await new Promise((resolve) => setTimeout(resolve, 1000))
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

test.describe('Time zone chip, browser in Chicago', () => {
  test.use({ ...DESKTOP, timezoneId: 'America/Chicago' })

  test('shows no chip while the zones match', async ({ page, context }) => {
    await openDashboard(page, context)
    await expect(anyChip(page)).toHaveCount(0)
  })
})

test.describe('Time zone chip, browser reporting UTC', () => {
  test.use({ ...DESKTOP, timezoneId: 'UTC' })

  test('shows no chip for a zone it cannot trust', async ({ page, context }) => {
    await openDashboard(page, context)
    await expect(anyChip(page)).toHaveCount(0)
  })
})

test.describe('notices a zone change while the page is open', () => {
  test.use(DESKTOP)
  test.skip(({ browserName }) => browserName !== 'chromium', 'Drives the zone through the Chrome DevTools Protocol')

  let setZone: (zone: string) => Promise<void>
  const dispatchFocus = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')))
  const dispatchVisibility = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

  test.beforeEach(async ({ page, context }) => {
    const cdp = await page.context().newCDPSession(page)
    setZone = async (zone) => {
      await cdp.send('Emulation.setTimezoneOverride', { timezoneId: '' })
      await cdp.send('Emulation.setTimezoneOverride', { timezoneId: zone })
    }
    await setZone('America/Chicago')
    await page.clock.install({ time: NOW })
    await openDashboard(page, context, false)
    await expect(anyChip(page)).toHaveCount(0)
  })

  async function showChipFromLisbon(page: Page) {
    await setZone(LISBON)
    await dispatchFocus(page)
    await expect(chip(page, 'Chicago')).toBeVisible()
  }

  test('on focus', async ({ page }) => {
    await setZone(LISBON)
    await expect(anyChip(page)).toHaveCount(0)
    await dispatchFocus(page)
    await expect(chip(page, 'Chicago')).toBeVisible()
  })

  test('on a visibility change', async ({ page }) => {
    await showChipFromLisbon(page)
    await setZone('America/Chicago')
    await dispatchVisibility(page)
    await expect(anyChip(page)).toHaveCount(0)
  })

  test('within a minute, with no event', async ({ page }) => {
    await setZone(LISBON)
    await page.clock.runFor(61_000)
    await expect(chip(page, 'Chicago')).toBeVisible()
  })

  test('to a zone it cannot trust', async ({ page }) => {
    await showChipFromLisbon(page)
    await setZone('UTC')
    await dispatchFocus(page)
    await expect(anyChip(page)).toHaveCount(0)
  })
})

test.describe('Time zone chip on a phone, browser in Lisbon', { tag: '@phone' }, () => {
  test.use({ timezoneId: LISBON, locale: 'en-US', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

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
