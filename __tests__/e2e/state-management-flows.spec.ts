import { test, expect } from '@playwright/test'
import {
  setupAuthentication,
  mockCommonApiRoutes,
  MOCK_USER_ID,
} from './helpers'

test.describe('State Management Flows', { tag: '@chromium-only' }, () => {
  test.beforeEach(async ({ page, context }) => {
    await setupAuthentication(page, context)
    await mockCommonApiRoutes(page)
  })

  // Note: coaching relationship auto-selection is tested in
  // coaching-relationship-selector-visibility.spec.ts ("auto-selects the
  // single relationship into sessionStorage on dashboard mount").

  test('should handle 403 API errors gracefully on the dashboard', async ({
    page,
  }) => {
    // Override coaching_sessions to return 403
    await page.route('**/coaching_sessions**', async (route) => {
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Forbidden' }),
      })
    })

    await page.goto('/dashboard')

    // The app should not crash — verify the dashboard still renders its
    // week panel despite the 403 on coaching_sessions.
    await expect(
      page.getByRole('region', { name: 'This week' })
    ).toBeVisible({ timeout: 15_000 })

    expect(page.url()).toContain('/dashboard')
  })

  test('logs out and returns to sign-in when an API call returns 401', async ({
    page,
    context,
  }) => {
    await page.route(`**/users/${MOCK_USER_ID}/coaching_sessions**`, async (route) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Unauthorized' }),
      })
    })

    // The backend's logout clears the session cookie; without that, the proxy
    // sends / straight back to /dashboard.
    let logouts = 0
    await page.route('**/delete', async (route) => {
      logouts++
      await context.clearCookies({ name: 'id' })
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: {} }),
      })
    })

    await page.goto('/dashboard')

    await expect(page).not.toHaveURL(/\/dashboard/, { timeout: 15_000 })
    await expect(page.getByPlaceholder('name@example.com')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sign In with Email' })).toBeVisible()
    expect(logouts).toBe(1)
  })
})
