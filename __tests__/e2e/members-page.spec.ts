import { test, expect, type Page } from '@playwright/test'
import {
  MEMBERS_URL,
  ORG_ID,
  SELF,
  actionsFor,
  member,
  mockActivity,
  mockMembers,
  pairing,
  rowOf,
  signInAsAdmin,
  type MockMember,
} from './members-helpers'

// The Members page against a mocked organization:
//   Test User (you, admin) and Pat Coach both coach Cara Test; Cara coaches Eli Young;
//   Pat and Robin Organizer (admin) are colleagues; Drew (invited) and Fay (expired) have no relationship.

const CARA = member('cara', 'Cara Test')
const PAT = member('pat', 'Pat Coach')
const ELI = member('eli', 'Eli Young')
const ROBIN = member('robin', 'Robin Organizer', 'Admin')
const DREW = member('drew', 'Drew Pending', 'User', 'pending')
const FAY = member('fay', 'Fay Expired', 'User', 'expired')
const MEMBERS = [SELF, CARA, PAT, ELI, ROBIN, DREW, FAY]

const RELATIONSHIPS = [
  pairing('rel-self-cara', SELF, CARA),
  pairing('rel-pat-cara', PAT, CARA),
  pairing('rel-cara-eli', CARA, ELI),
  pairing('rel-pat-robin', PAT, ROBIN, 'colleague'),
]

const FULL_COUNT = 'Acme Corp · 7 people · 2 invited'

const countLine = (page: Page) => page.getByText(/^Acme Corp · /)
const tree = (page: Page) => page.getByRole('list', { name: 'Members by relationship' })
const peopleOf = (page: Page, first: string) => page.getByRole('list', { name: `People ${first} works with` })

async function openMembers(page: Page, members: MockMember[] = MEMBERS) {
  await mockMembers(page, () => members)
  await mockActivity(page, [])
  await page.goto(MEMBERS_URL)
  await expect(countLine(page)).toBeVisible()
}

async function search(page: Page, query: string) {
  await page.getByRole('button', { name: 'Search members' }).click()
  await page.getByRole('searchbox', { name: 'Find a person' }).fill(query)
}

async function chooseRole(page: Page, role: 'Admins' | 'Members' | 'All roles') {
  await page.getByRole('button', { name: 'Role' }).click()
  await page.getByRole('menuitemradio', { name: new RegExp(`^${role}`) }).click()
}

test.describe('Members page', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test.beforeEach(async ({ page, context }) => {
    await signInAsAdmin(page, context, RELATIONSHIPS)
  })

  test('switches views and remembers the choice across a reload', async ({ page }) => {
    await openMembers(page)
    await expect(page.getByRole('radio', { name: 'By relationship' })).toBeChecked()
    await expect(tree(page)).toBeVisible()
    await expect(countLine(page)).toHaveText(FULL_COUNT)

    await page.getByRole('radio', { name: 'All people' }).click()
    const table = page.getByRole('table', { name: 'Members' })
    await expect(table.getByRole('columnheader')).toHaveText(['Person', 'Org role', 'Last active', 'Last login', 'Coached by', ''])
    // You first, then by name.
    await expect(table.getByRole('row').filter({ has: page.getByRole('cell') }).getByRole('cell').first()).toContainText('Test User')

    await page.reload()
    await expect(page.getByRole('radio', { name: 'All people' })).toBeChecked()
    await expect(page.getByRole('table', { name: 'Members' })).toBeVisible()
  })

  test('nests By relationship under the people with no coach', async ({ page }) => {
    await openMembers(page)
    const groups = tree(page).locator(':scope > li')
    await expect(groups).toHaveCount(3)
    await expect(groups.nth(0)).toContainText('Test UserYou')
    await expect(groups.nth(0)).toContainText('Coaches 1 person')
    await expect(groups.nth(1)).toContainText('Pat Coach')
    await expect(groups.nth(2)).toContainText('Robin Organizer')
    await expect(groups.nth(2)).toContainText('1 colleague')

    const testPeople = peopleOf(page, 'Test')
    await expect(testPeople).toContainText('Also coached by Pat')
    await expect(peopleOf(page, 'Cara').first()).toContainText('Eli Young')
    await expect(peopleOf(page, 'Cara').first()).toContainText('Coached by Cara')

    const colleague = peopleOf(page, 'Pat').locator(':scope > li').filter({ hasText: 'Robin Organizer' })
    await expect(colleague.getByText('Colleague', { exact: true })).toBeVisible()

    await expect(page.getByRole('heading', { name: 'No relationships yet · 2' })).toBeVisible()
    const unpaired = page.getByRole('list', { name: 'No relationships yet' })
    await expect(unpaired.locator(':scope > li')).toHaveText([/Drew Pending/, /Fay Expired/])
    await expect(unpaired.getByText('Invited', { exact: true }).filter({ visible: true })).toHaveCount(1)
    await expect(unpaired.getByText('Invitation expired', { exact: true }).filter({ visible: true })).toHaveCount(1)
  })

  test('collapses and expands a group', async ({ page }) => {
    await openMembers(page)
    const collapse = page.getByRole('button', { name: "Collapse Test User's people" })
    await expect(collapse).toHaveAttribute('aria-expanded', 'true')
    await collapse.click()

    const expand = page.getByRole('button', { name: "Expand Test User's people" })
    await expect(expand).toHaveAttribute('aria-expanded', 'false')
    await expect(peopleOf(page, 'Test')).toBeHidden()
    await expand.click()
    await expect(peopleOf(page, 'Test')).toBeVisible()
  })

  test('search keeps the matches and dims the people above them', async ({ page }) => {
    await openMembers(page)
    await search(page, 'eli')

    await expect(countLine(page)).toHaveText('Acme Corp · 1 of 7 people · 2 invited')
    await expect(page.getByText('Eli Young', { exact: true }).first()).toBeVisible()
    await expect(rowOf(page, 'Eli Young')).toHaveCSS('opacity', '1')
    await expect(rowOf(page, 'Test User')).toHaveCSS('opacity', '0.45')
    await expect(rowOf(page, 'Cara Test')).toHaveCSS('opacity', '0.45')
    await expect(page.getByText('Robin Organizer')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Collapse .* people/ })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: /No relationships yet/ })).toHaveCount(0)
  })

  test('the role filter shows a chip and the filtered count', async ({ page }) => {
    await openMembers(page)
    await chooseRole(page, 'Admins')

    await expect(countLine(page)).toHaveText('Acme Corp · 2 of 7 people · 2 invited')
    await expect(page.getByRole('button', { name: /Admins/ }).first()).toBeVisible()
    await expect(rowOf(page, 'Pat Coach')).toHaveCSS('opacity', '0.45')
    await expect(page.getByText('Eli Young')).toHaveCount(0)

    await page.getByRole('radio', { name: 'All people' }).click()
    await expect(page.getByRole('table', { name: 'Members' }).getByRole('row')).toHaveCount(3)
  })

  test('search and the role filter together, with no match and its clear', async ({ page }) => {
    await openMembers(page)
    await chooseRole(page, 'Admins')
    await search(page, 'zed')

    await expect(page.getByText('No admins match “zed”.')).toBeVisible()
    await expect(page.getByText('Check the spelling, or try another role.')).toBeVisible()
    await page.getByRole('button', { name: 'Clear search and filter' }).click()

    await expect(countLine(page)).toHaveText(FULL_COUNT)
    await expect(tree(page).locator(':scope > li')).toHaveCount(3)
  })

  test('search alone with no match offers to clear it', async ({ page }) => {
    await openMembers(page)
    await search(page, 'zed')
    await expect(page.getByText('No one matches “zed”.')).toBeVisible()
    await page.getByRole('button', { name: 'Clear search' }).filter({ hasText: 'Clear search' }).click()
    await expect(countLine(page)).toHaveText(FULL_COUNT)
  })

  test('the ⋯ menu lists its actions in order', async ({ page }) => {
    await openMembers(page)

    await actionsFor(page, 'Fay Expired').click()
    await expect(page.getByRole('menuitem')).toHaveText([
      'Resend invitation',
      'Pair with other member',
      'Grant organization admin access',
      'Remove from organization',
      'Delete account…',
    ])
    await page.keyboard.press('Escape')

    await actionsFor(page, 'Cara Test').click()
    await expect(page.getByRole('menuitem')).toHaveText([
      'Pair with other member',
      'Change relationship type',
      'Grant organization admin access',
      'Remove from organization',
      'Delete account…',
    ])
    await page.keyboard.press('Escape')

    await actionsFor(page, 'Test User').click()
    await expect(page.getByRole('menuitem')).toHaveText(['Pair with other member', 'Change relationship type'])
  })

  test('Delete account asks first, then deletes the account and refreshes', async ({ page }) => {
    let members = MEMBERS
    const deletes: string[] = []
    await page.route(`**/organizations/${ORG_ID}/users/*`, async (route) => {
      if (route.request().method() !== 'DELETE') return route.fallback()
      deletes.push(new URL(route.request().url()).pathname)
      members = members.filter((m) => m.id !== DREW.id)
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: null }) })
    })
    await mockMembers(page, () => members)
    await mockActivity(page, [])
    await page.goto(MEMBERS_URL)

    await actionsFor(page, 'Drew Pending').click()
    await page.getByRole('menuitem', { name: 'Delete account…' }).click()
    const dialog = page.getByRole('alertdialog', { name: "Delete Drew Pending's account" })
    await expect(dialog).toContainText("This deletes Drew Pending's account in every organization and it can't be undone.")
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
    expect(deletes).toEqual([])

    await actionsFor(page, 'Drew Pending').click()
    await page.getByRole('menuitem', { name: 'Delete account…' }).click()
    await dialog.getByRole('button', { name: 'Delete account' }).click()

    await expect.poll(() => deletes).toEqual([`/organizations/${ORG_ID}/users/${DREW.id}`])
    await expect(dialog).toBeHidden()
    await expect(page.getByText('Drew Pending')).toHaveCount(0)
    await expect(countLine(page)).toHaveText('Acme Corp · 6 people · 1 invited')
  })

  test('Resend invitation from the menu', async ({ page }) => {
    const resends: string[] = []
    await page.route('**/organizations/*/users/*/resend-invite', async (route) => {
      resends.push(new URL(route.request().url()).pathname)
      await route.fulfill({ status: 204, body: '' })
    })
    await openMembers(page)

    await actionsFor(page, 'Fay Expired').click()
    await page.getByRole('menuitem', { name: 'Resend invitation' }).click()

    await expect.poll(() => resends).toEqual([`/organizations/${ORG_ID}/users/${FAY.id}/resend-invite`])
    await expect(page.getByText('Invitation resent to fay@example.com')).toBeVisible()
  })

  test('a failed list shows Members did not load with Try again', async ({ page }) => {
    let ok = false
    await page.route('**/organizations/*/users', (route) =>
      ok
        ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: MEMBERS }) })
        : route.fulfill({ status: 500, contentType: 'application/json', body: '{}' })
    )
    await mockActivity(page, [])
    await page.goto(MEMBERS_URL)

    await expect(page.getByText('Members did not load.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Members', exact: true })).toBeVisible()
    ok = true
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(countLine(page)).toHaveText(FULL_COUNT)
    await expect(tree(page)).toBeVisible()
  })

  test('the column header stays pinned under the app header', async ({ page }) => {
    const crowd = Array.from({ length: 30 }, (_, n) => member(`extra-${n}`, `Extra Person${String(n).padStart(2, '0')}`))
    await openMembers(page, [...MEMBERS, ...crowd])
    await page.getByRole('radio', { name: 'All people' }).click()
    const header = page.getByRole('columnheader', { name: 'Person' })
    await expect(header).toBeVisible()

    await page.mouse.wheel(0, 900)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(600)
    await expect.poll(async () => (await header.boundingBox())?.y).toBe(56)
  })
})

test.describe('Members page on a narrow phone', { tag: '@phone' }, () => {
  test.use({ viewport: { width: 360, height: 780 } })

  const DANA = member('dana', 'Dana Inactive', 'User', 'expired')

  test('a child keeps its full name with the pill on line 2, and the title stays on one line', async ({ page, context }) => {
    await signInAsAdmin(page, context, [...RELATIONSHIPS, pairing('rel-self-dana', SELF, DANA)])
    await openMembers(page, [...MEMBERS, DANA])
    const child = peopleOf(page, 'Test').locator(':scope > li').filter({ hasText: 'Dana Inactive' })
    const name = child.getByText('Dana Inactive', { exact: true })
    expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await expect(child.locator('[data-folded-line]').getByText('Expired', { exact: true })).toBeVisible()
    await expect(child.getByText('Expired', { exact: true }).filter({ visible: true })).toHaveCount(1)

    const title = page.getByRole('heading', { name: 'Members', level: 1 })
    expect(
      await title.evaluate((el) => el.scrollWidth <= el.clientWidth && el.clientHeight < 2 * parseFloat(getComputedStyle(el).lineHeight))
    ).toBe(true)
    const add = (await page.getByRole('button', { name: 'Add member' }).boundingBox())!
    expect([add.width, add.height]).toEqual([44, 44])
    const menu = (await actionsFor(page, 'Dana Inactive').boundingBox())!
    expect([menu.width, menu.height]).toEqual([44, 44])
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  })
})

test.describe('Members page on a phone', { tag: '@phone' }, () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test.beforeEach(async ({ page, context }) => {
    await signInAsAdmin(page, context, RELATIONSHIPS)
    await openMembers(page)
  })

  test('rows fold their columns into a second line', async ({ page }) => {
    const folded = (name: string) => rowOf(page, name).locator('[data-folded-line]')
    await expect(folded('Test User')).toHaveText('You · Admin · No activity yet · Coaches 1')
    // Too long for one line beside the ⋯ at 390, so it wraps rather than clips.
    const clip = await folded('Test User').evaluate((el) => ({
      lines: Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)),
      clipped: el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth,
    }))
    expect(clip).toEqual({ lines: 2, clipped: false })
    await expect(folded('Cara Test')).toHaveText('Coaching · No activity yet')
    // Children skip the chevron's slot, so the name fits; their line hangs from the chevron's center.
    const name = peopleOf(page, 'Test').getByText('Cara Test', { exact: true }).first()
    expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const chevron = (await page.getByRole('button', { name: "Collapse Test User's people" }).boundingBox())!
    const line = await peopleOf(page, 'Test').evaluate(
      (el) => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el, '::before').left)
    )
    expect(line).toBeCloseTo(chevron.x + chevron.width / 2, 0)
    // Below sm the pill leads the folded line.
    await expect(folded('Fay Expired')).toHaveText(/Member · Never logged in$/)
    await expect(folded('Fay Expired').getByText('Expired', { exact: true })).toBeVisible()
    await expect(rowOf(page, 'Fay Expired').getByText('Expired', { exact: true }).filter({ visible: true })).toHaveCount(1)
    await expect(page.getByText('Invitation expired').filter({ visible: true })).toHaveCount(0)
    await expect(actionsFor(page, 'Fay Expired')).toBeVisible()
    // No column header above the first group, so no hairline either.
    await expect(tree(page).locator(':scope > li').first()).toHaveCSS('border-top-width', '0px')

    await page.getByRole('radio', { name: 'All people' }).click()
    await expect(folded('Eli Young')).toHaveText('Coached by Cara · No activity yet')
    await expect(folded('Robin Organizer')).toHaveText('Admin · No activity yet')
  })

  test('the title row has + Add, and the view switch spans the width', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeVisible()
    const view = await page.getByRole('radiogroup', { name: 'View' }).boundingBox()
    const panel = await page.getByRole('list', { name: 'Members by relationship' }).boundingBox()
    expect((await page.getByRole('radio', { name: 'All people' }).boundingBox())!.height).toBe(44)
    expect(Math.abs(view!.width - panel!.width)).toBeLessThanOrEqual(26)
  })

  test('search lays over the title row and leaves a dot when closed with text', async ({ page }) => {
    await search(page, 'eli')
    const field = await page.getByRole('searchbox', { name: 'Find a person' }).boundingBox()
    expect(field!.width).toBeGreaterThan(250)
    await expect(countLine(page)).toHaveText('Acme Corp · 1 of 7 people · 2 invited')

    await page.getByText(/^Acme Corp · /).click()
    await expect(page.getByRole('searchbox')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Search members' }).locator('[data-query-dot]')).toBeVisible()
    await expect(countLine(page)).toHaveText('Acme Corp · 1 of 7 people · 2 invited')
  })
})

/** You plus 239 others: 50 each under A to D, then 39 under E. */
const LARGE_ORG = [
  SELF,
  ...Array.from({ length: 239 }, (_, n) => {
    const name = `${'ABCDE'[Math.floor(n / 50)]}${String(n % 50).padStart(3, '0')}`
    return member(`m-${name}`, `${name} Person`)
  }),
]

const pager = (page: Page) => page.getByRole('navigation', { name: 'Pages' })
const firstRow = (page: Page) => page.getByRole('table', { name: 'Members' }).getByRole('row').nth(1)

async function openAllPeoplePaged(page: Page) {
  await openMembers(page, LARGE_ORG)
  await page.getByRole('radio', { name: 'All people' }).click()
  await expect(pager(page)).toContainText('1–51 of 240 people')
}

test.describe('Members page, paged by name', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test.beforeEach(async ({ page, context }) => {
    await signInAsAdmin(page, context, [])
  })

  test('pages All people by name ranges, pinning you above page one', async ({ page }) => {
    await openAllPeoplePaged(page)
    await expect(pager(page).getByRole('listitem')).toHaveText(['A', 'B', 'C', 'D', 'E'])
    await expect(pager(page).getByRole('button', { name: 'Page A' })).toHaveAttribute('aria-current', 'page')
    await expect(pager(page).getByRole('button', { name: 'Previous page' })).toBeDisabled()
    await expect(firstRow(page)).toContainText('Test User')

    await page.getByRole('radio', { name: 'By relationship' }).click()
    await expect(pager(page)).toHaveCount(0)
    await page.getByRole('radio', { name: 'All people' }).click()

    await page.mouse.wheel(0, 3000)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1000)
    const pageB = pager(page).getByRole('button', { name: 'Page B' })
    await pageB.click()
    await expect(pager(page)).toContainText('52–101 of 240 people')
    await expect(pageB).toHaveAttribute('aria-current', 'page')
    await expect(pageB).toBeFocused()
    await expect(firstRow(page)).toContainText('B000 Person')
    // The panel's top comes back into view under the app header.
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(1000)

    await pager(page).getByRole('button', { name: 'Page E' }).click()
    await expect(pager(page)).toContainText('202–240 of 240 people')
    await expect(pager(page).getByRole('button', { name: 'Next page' })).toBeDisabled()
  })

  test('a search of 50 or fewer drops the pager, and clearing it starts on page one', async ({ page }) => {
    await openAllPeoplePaged(page)
    await pager(page).getByRole('button', { name: 'Next page' }).click()
    await expect(pager(page)).toContainText('52–101 of 240 people')

    await search(page, 'C0')
    await expect(pager(page)).toHaveCount(0)
    await page.getByRole('searchbox', { name: 'Find a person' }).fill('')
    await expect(pager(page)).toContainText('1–51 of 240 people')
  })
})

test.describe('Members page, paged on a phone', { tag: '@phone' }, () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('shows the arrows around the current range, without scrolling sideways', async ({ page, context }) => {
    await signInAsAdmin(page, context, [])
    await openAllPeoplePaged(page)
    await expect(pager(page).getByText('A · 1 of 5')).toBeVisible()
    await expect(pager(page).getByRole('list')).toBeHidden()
    const next = pager(page).getByRole('button', { name: 'Next page' })
    expect((await next.boundingBox())!.height).toBe(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

    await next.click()
    await expect(pager(page).getByText('B · 2 of 5')).toBeVisible()
    await expect(pager(page)).toContainText('52–101 of 240 people')
  })
})
