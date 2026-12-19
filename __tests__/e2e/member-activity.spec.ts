import { test, expect, type Page } from '@playwright/test'
import { MOCK_USER_ID } from './helpers'
import { MEMBERS_URL, SELF, member, mockActivity, mockMembers, signInAsAdmin } from './members-helpers'

// The activity columns are elapsed times, so no zone, browser or display, may change them.

const NOW = '2026-12-19T15:00:00Z'

const MEMBERS = [
  SELF,
  member('active', 'Avery Member'),
  member('away', 'Blake Member'),
  member('nologin', 'Casey Member'),
  member('pending', 'Drew Member', 'User', 'pending'),
  member('quiet', 'Eve Member'),
]

// NOW is 9:00 AM Dec 19 in Chicago and midnight Dec 20 in Tokyo. Blake's 24.5 hours ago is
// one calendar day back in Chicago (Dec 18, 8:30 AM) and two in Tokyo (Dec 18, 11:30 PM).
const ACTIVITY = [
  { user_id: 'active', last_active_at: '2026-12-19T14:58:00Z', last_login_at: '2026-12-19T13:00:00Z' },
  { user_id: 'away', last_active_at: '2026-12-18T14:30:00Z', last_login_at: '2026-12-07T15:00:00Z' },
  { user_id: 'nologin', last_active_at: '2026-12-10T15:00:00Z', last_login_at: null },
]

/** Last active, then Last login. */
const EXPECTED: Record<string, [string, string]> = {
  'Avery Member': ['Active now', '2 hours ago'],
  'Blake Member': ['1 day ago', '12 days ago'],
  'Casey Member': ['9 days ago', ''],
  'Drew Member': ['Never logged in', ''],
  'Eve Member': ['No activity yet', ''],
}

const cells = (page: Page, name: string) => page.getByRole('row').filter({ hasText: name }).getByRole('cell')
const lastActive = (page: Page, name: string) => cells(page, name).nth(2)
const lastLogin = (page: Page, name: string) => cells(page, name).nth(3)

async function expectColumns(page: Page) {
  for (const [name, [active, login]] of Object.entries(EXPECTED)) {
    await expect(lastActive(page, name)).toHaveText(active)
    await expect(lastLogin(page, name)).toHaveText(login)
  }
}

async function openAllPeople(page: Page) {
  await page.goto(MEMBERS_URL)
  await page.getByRole('radio', { name: 'All people' }).click()
  await expect(page.getByRole('table', { name: 'Members' })).toBeVisible()
}

const activityResponse = (ok: boolean) =>
  ok
    ? { status: 200, contentType: 'application/json', body: JSON.stringify({ data: ACTIVITY }) }
    : { status: 500, contentType: 'application/json', body: '{}' }

test.describe('Member activity columns', () => {
  test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } })

  test.beforeEach(async ({ page, context }) => {
    await page.clock.setFixedTime(NOW)
    await signInAsAdmin(page, context)
    await mockMembers(page, () => MEMBERS)
  })

  test('Last active and Last login read in words, Active now with its dot', async ({ page }) => {
    await mockActivity(page, ACTIVITY)
    await openAllPeople(page)

    await expectColumns(page)
    await expect(lastActive(page, 'Avery Member').locator('.bg-positive-solid')).toBeVisible()
  })

  test('cells show skeleton bars while activity is on its way', async ({ page }) => {
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/organizations/*/user_activity', async (route) => {
      await held
      await route.fulfill(activityResponse(true))
    })
    await openAllPeople(page)

    await expect(lastActive(page, 'Avery Member').locator('.animate-pulse')).toBeVisible()
    await expect(lastLogin(page, 'Avery Member').locator('.animate-pulse')).toBeVisible()
    release()
    await expect(lastActive(page, 'Avery Member')).toHaveText('Active now')
  })

  test('a failed read shows faint dashes and one toast that tries again', async ({ page }) => {
    let ok = false
    await page.route('**/organizations/*/user_activity', (route) => route.fulfill(activityResponse(ok)))
    await openAllPeople(page)

    await expect(lastActive(page, 'Avery Member').getByLabel('Not available')).toHaveText('–')
    await expect(lastLogin(page, 'Avery Member').getByLabel('Not available')).toHaveText('–')
    await expect(page.getByText('Member activity did not load.')).toHaveCount(1)

    ok = true
    await page.getByRole('button', { name: 'Try again' }).click()
    await expectColumns(page)
  })
})

test.describe('Member activity columns across zones', () => {
  // Keep untagged: untagged tests run only on chromium, the one browser with the DevTools Protocol.
  test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } })

  test('read the same in Chicago, after the browser moves to Tokyo, and showing Tokyo time', async ({
    page,
    context,
  }) => {
    const cdp = await context.newCDPSession(page)
    const setZone = async (zone: string) => {
      await cdp.send('Emulation.setTimezoneOverride', { timezoneId: '' })
      await cdp.send('Emulation.setTimezoneOverride', { timezoneId: zone })
    }
    await setZone('America/Chicago')
    await page.clock.setFixedTime(NOW)
    await signInAsAdmin(page, context)
    await mockMembers(page, () => MEMBERS)
    await mockActivity(page, ACTIVITY)

    await openAllPeople(page)
    await expectColumns(page)

    await setZone('Asia/Tokyo')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.getByRole('button', { name: 'Use Tokyo time' }).click()
    await expect(page.getByRole('button', { name: 'Use Tokyo time' })).toHaveCount(0)
    await expectColumns(page)

    // Switching needn't redraw the cells; a fresh render in Tokyo time must match too.
    await page.reload()
    await expectColumns(page)
    await expect
      .poll(() => page.evaluate((id) => JSON.parse(localStorage.getItem('timezone-display') ?? '{}').state?.byUser?.[id]?.override, MOCK_USER_ID))
      .toBe('America/Chicago|Asia/Tokyo')
  })
})
