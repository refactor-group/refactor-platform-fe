# Test Plan: Manually Testing the Members Page

This plan checks the Members page against a real backend: the header and its controls, the By relationship and All people views, search and the role filter, the ⋯ menu and its dialogs, loading and failure states, and the phone layout. Activity columns have their own plan, `member_activity_manual_testing.md`; role changes in depth live in `member_role_change_manual_testing.md`.

Each part names the PR that delivers it. Parts for later PRs are placeholders until those PRs add them.

Results go in the PR, not in this plan.

## 1. Prerequisites

1. **Backend:** `main` on `:4000`, started with `ALLOWED_ORIGINS` including the frontend's origin, email off (`RESEND_API_KEY=` and `SESSION_REMINDER_EMAIL_TEMPLATE_ID=` blank). Use a scratch database for Part 5's deletes; never delete on the shared dev database.
2. **Frontend:** the branch under test, `npm run dev` on `:3000`.
3. **Logins** (`PW_*_LOGIN_*` in `.env.local`; never paste values here). Clear cookies and localStorage between logins.
   - **Admin:** `PW_ORG_ADMIN_LOGIN_*`, an admin of the target organization.
   - **Member:** `PW_USER_LOGIN_*`, a plain member of the same organization who coaches someone.
   - **Super admin:** `PW_SUPER_ADMIN_LOGIN_*`, for the last-admin refusal.
4. **Fixture.** The target organization needs:

   | Shape | Example |
   | --- | --- |
   | A person with two coaches | C coached by both the admin and A |
   | A coaching chain | The admin coaches C, C coaches D |
   | Colleagues | A and B are colleagues |
   | A coach with six or more coachees | For the long second line in Part 7 |
   | A pending invite | P invited, not yet accepted |
   | An expired invite | X invited, link expired |
   | Someone with no relationship | U |
   | The organization's only admin besides the viewer | For Part 8, or none for the last-admin case |

5. **Widths:** 360, 390 (phone), 768 (tablet), 1024 and 1440 (desktop), 900 tall. Light and Dark.

## 2. Part 1: Header and views (PR 3)

At 1440, as the admin, open Members from the user menu.

**Pass:**
- Title "Members"; under it "{Organization} · N people · K invited", K counting pending and expired invites.
- Controls on the right: the **By relationship / All people** switch, the role filter, the search button, then **Add member**.
- By relationship is chosen the first time. Choose All people and reload: All people is still chosen, with no flash of By relationship. Sign in as the member on the same browser: their own choice, not the admin's.
- While the list loads, five gray skeleton rows sit inside the panel; header and controls are already there.

## 3. Part 2: By relationship (PR 3)

**Pass:**
- Top rows are the people with no coach who are in a relationship. You come first, then by name.
- Each top row: avatar, name ("You" beside your own), email, Org role, Last active, and a summary ("Coaches 3 people · 1 colleague", or "Coached by {first}" when you have only a coach).
- Beneath, on a thin line from the avatar: coachees with a gray **Coaching** pill, then colleagues with an outlined **Colleague** pill, each by name.
- The chain: D nests under C, under the admin, with "Coached by C" beside D's pill.
- C appears under both coaches; under one it reads "Also coached by {other first}".
- A and B each list the other with a **Colleague** pill.
- Last, "No relationships yet · N" lists U, P and X. P reads **Invited**, X **Invitation expired**. Admins see **Pair with someone** in the last column; the member doesn't.
- Every top row starts with a chevron slot, so all top avatars line up; rows with people under them show a chevron there. The chevron collapses a group ("Collapse {name}'s people") and expands it again. Collapsed groups stay collapsed while you switch views and come back.
- Hover a row: its background tints and ⋯ appears; the chevron always shows. Tab to them: they show on keyboard focus too.

## 4. Part 3: All people (PR 3)

**Pass:**
- One row per person, you pinned first, then by name. Columns: Person, Org role, Last active, Last login, Coached by.
- Coached by: "No coach", one or two full names, or "Name, Name +N".
- Scroll down: the column header pins under the app header and stays aligned with the columns.

## 5. Part 4: Search and the role filter (PR 3)

**Pass:**
- Search "D": D shows, with C and the admin above it dimmed. The count reads "{Org} · 1 of N people · K invited". Chevrons hide while searching. Search by an email: it matches.
- Clear the search: every group returns, collapsed ones still collapsed.
- Role filter **Admins** (its menu shows counts): only admins and the people above them (dimmed); an "Admins" chip beside the count, with an × that clears it. Below 1024 the filter icon carries a dot.
- Admins plus a search that matches no admin: "No admins match “…”.", "Check the spelling, or try another role.", **Clear search and filter** resets both.
- A search alone with no match: "No one matches “…”." and **Clear search**.

## 6. Part 5: The ⋯ menu and dialogs (PR 3)

As the admin.

**Pass:**
- On X (expired): **Resend invitation**, **Pair with other member**, **Grant organization admin access**, a divider, **Remove from organization**, **Delete account…** in red. Each item is on one line at every width.
- On someone with a relationship, **Change relationship type** follows Pair with other member.
- On your own row: only Pair with other member and Change relationship type.
- The member sees no ⋯ at all.
- **Resend invitation** on X: toast "Invitation resent to {email}". No resend link sits beside the pill at any width; Resend lives only in the menu.
- **Pair with other member** opens the pairing dialog; pair U with A as colleagues: U leaves "No relationships yet" and appears under A with a Colleague pill.
- **Grant** on a member, then **Revoke**: toasts name the new role; the Org role column updates.
- As the super admin, **Revoke** on the organization's only admin: toast "They're this organization's only admin · Make someone else an admin first". Nothing appears inline on the row.
- **Remove from organization** on someone with coaching history: the remove dialog names the organization; confirming removes them from the list.
- **Delete account…** on someone with coaching history: the dialog reads "Delete {Name}'s account" and "This deletes {Name}'s account in every organization and it can't be undone." **Cancel** closes it with no request. Confirming is refused with "{Name} has coaching history · Remove them from this organization instead", whose **Remove from organization** opens the remove dialog.
- **Delete account…** on P (no history), on the scratch database: the row disappears and the count drops.

## 7. Part 6: States (PR 3)

**Pass:**
- Block `GET /organizations/{id}/users` (DevTools request blocking) and reload: header and controls render; the panel shows "Members did not load." with **Try again**. Unblock and press it: the list fills.
- Block `user_activity`: covered by `member_activity_manual_testing.md` 2.11.

## 8. Part 7: Widths and phones (PR 3)

**Pass:**
- **1024:** all columns. **768–1023:** Last login drops; the last column truncates with the full text on hover.
- **Below 768:** each row folds into a second line under the name: top rows "Admin · 3 hours ago · Coaches 6"; child rows "Coaching · Active now"; All people "Coached by {first} · …" or "No coach · …". The invite pill reads **Expired**. The ⋯ is always visible with a 44px target. No hairline above the first row. The chevron stays at the far left of a top row, and the line to its people runs down from the chevron's center; the second line wraps to a second line rather than cutting off; check the coach with six or more coachees at 390 and 360.
- **Below 640:** "Members" at 26px on one line with icon buttons for search and filter and **+ Add** on the same row (at 360, Add is a 44px **+**, named "Add member"); the count under the title; the view switch full width at 44px. In both views the name line holds only the name: an invite pill (**Expired**, **Invited**) starts the second line, and your row's second line starts "You · ". At 390 and 360 every name shows in full, the ⋯ keeps a 44px target, and nothing scrolls sideways.
- Phone search: the field lays over the title row, 44px tall with 16px text, and focusing it doesn't zoom the page. Type, then tap elsewhere: the field closes, the text stays applied, and the search button shows a dot. Reopen: the text is still there.
- Dark at 390: pills, dimmed rows and connector lines stay legible.

## 9. Part 8: Paging (PR 4)

Needs an organization of more than 100 people, on a scratch database (240 makes five or so pages). As its admin, at 1440, choose All people.

**Pass:**
- A footer inside the panel: "1–51 of N people" on the left, and on the right a previous arrow, pages labeled by letters ("A–C", "D–H"), a next arrow. You sit first on page one, above the A names.
- The current page is a gray pill; the others are muted and gray on hover. Previous is disabled on page one, next on the last page.
- Choose the second page: its range reads "52–101 of N people", its rows start at its first letter, and if you had scrolled down the panel's top comes back under the app header. Focus stays on the page you chose; arrow to the last page and focus moves to previous.
- More than seven pages: the middle collapses to "…" around the current page.
- Search for something matching 50 or fewer: the footer goes away. Clear it: page one again. From page two, changing the search, the role filter or the view each returns to page one.
- By relationship never shows a footer. An organization of 100 or fewer never pages.
- At 390 and 360: 44px arrows at both ends, "B · 2 of 5" over the range between them, no sideways scroll. Light and Dark.
