import { test, expect, type Page } from '@playwright/test'
import {
  setupAuthentication,
  mockCommonApiRoutes,
  AUTH_STORE_STATE,
  MOCK_USER_ID,
  json,
} from './helpers'

// The activity lines are elapsed times, so no zone, browser or display, may change them.

const ORG_ID = 'org-1'
const NOW = '2026-12-19T15:00:00Z'

const role = (userId: string, kind: 'Admin' | 'User') => ({
  id: `role-${userId}`,
  user_id: userId,
  role: kind,
  organization_id: ORG_ID,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
})

const member = (id: string, first: string, invite_status: string | null = null) => ({
  id,
  email: `${first.toLowerCase()}@example.com`,
  first_name: first,
  last_name: 'Member',
  display_name: `${first} Member`,
  timezone: 'America/Chicago',
  roles: [role(id, id === MOCK_USER_ID ? 'Admin' : 'User')],
  invite_status,
})

const SELF = { ...AUTH_STORE_STATE.state.userSession, roles: [role(MOCK_USER_ID, 'Admin')] }
const ADMIN_AUTH = { ...AUTH_STORE_STATE, state: { ...AUTH_STORE_STATE.state, userSession: SELF } }

const MEMBERS = [
  SELF,
  member('active', 'Avery'),
  member('away', 'Blake'),
  member('nologin', 'Casey'),
  member('pending', 'Drew', 'pending'),
]

// NOW is 9:00 AM Dec 19 in Chicago and midnight Dec 20 in Tokyo. Blake's 24.5 hours ago is
// one calendar day back in Chicago (Dec 18, 8:30 AM) and two in Tokyo (Dec 18, 11:30 PM).
const ACTIVITY = [
  { user_id: 'active', last_active_at: '2026-12-19T14:58:00Z', last_login_at: '2026-12-19T13:00:00Z' },
  { user_id: 'away', last_active_at: '2026-12-18T14:30:00Z', last_login_at: '2026-12-07T15:00:00Z' },
  { user_id: 'nologin', last_active_at: '2026-12-10T15:00:00Z', last_login_at: null },
]

const EXPECTED: Record<string, string> = {
  Avery: 'Active now · Last login 2 hours ago',
  Blake: 'Last active 1 day ago · Last login 12 days ago',
  Casey: 'Last active 9 days ago',
  Drew: 'Never logged in',
}

const activityLine = (page: Page, first: string) =>
  page.locator('div.flex.items-center.p-4').filter({ hasText: `${first} Member` }).locator('p.tabular-nums')

// The separator is its own flex item, so the text has no space before it.
const tidy = (text: string) => text.replace(/\s*·\s*/g, ' · ').trim()

async function expectLines(page: Page) {
  for (const [first, line] of Object.entries(EXPECTED)) {
    await expect.poll(async () => tidy(await activityLine(page, first).innerText())).toBe(line)
  }
}

test.describe('Member activity lines across zones', () => {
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
    await setupAuthentication(page, context)
    await page.addInitScript((auth) => localStorage.setItem('auth-store', auth), JSON.stringify(ADMIN_AUTH))
    await mockCommonApiRoutes(page, { relationships: [] })
    await page.route('**/organizations/*/users', (route) => route.fulfill(json(MEMBERS)))
    await page.route('**/organizations/*/user_activity', (route) => route.fulfill(json(ACTIVITY)))

    await page.goto(`/organizations/${ORG_ID}/members`)
    await expectLines(page)

    await setZone('Asia/Tokyo')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.getByRole('button', { name: 'Use Tokyo time' }).click()
    await expect(page.getByRole('button', { name: 'Use Tokyo time' })).toHaveCount(0)
    await expectLines(page)

    // Switching needn't redraw the lines; a fresh render in Tokyo time must match too.
    await page.reload()
    await expectLines(page)
    await expect
      .poll(() => page.evaluate((id) => JSON.parse(localStorage.getItem('timezone-display') ?? '{}').state?.byUser?.[id]?.override, MOCK_USER_ID))
      .toBe('America/Chicago|Asia/Tokyo')
  })
})
