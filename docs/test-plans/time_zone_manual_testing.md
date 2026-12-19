# Test Plan: Manually Testing the Time Zone Display

This plan checks how the app shows times when the browser's zone differs from the profile's: the "Showing … time" chip on the week grid, its "Show times in" menu, switching zones on this device, and scheduling and due dates while the switch is on.

Each part names the PR that delivers it. Parts for later PRs are placeholders until those PRs add them.

Results go in the PR, not in this plan.

## 1. Prerequisites

1. **Backend:** run `main` on `:4000` with email off: `RESEND_API_KEY=` and `SESSION_REMINDER_EMAIL_TEMPLATE_ID=` both blank.
2. **Frontend:** check out the branch under test and run `npm run dev` on `:3000`.
3. **Logins** (`PW_*_LOGIN_*` in `.env.local`). Clear cookies and localStorage between logins.
   - **Coach:** `PW_USER_LOGIN_EMAIL` / `PW_USER_LOGIN_PASSWORD`, profile time zone **America/Chicago**, coaches the coachee below and can schedule sessions.
   - **Coachee:** coached by the coach. Used to read sessions and due dates from the other side.
4. **Seed the coach's current organization** relative to the current week (Monday to Sunday in Chicago):

   | Session | When (Chicago) |
   | --- | --- |
   | **Evening** | This Tuesday at 8:30 PM, 50 min |
   | **Morning** | This Thursday at 10:00 AM, 50 min |

   Run on a Tuesday afternoon in Chicago if you can, so the Evening session is still ahead and falls today.
5. **Emulating the browser's zone:** Chrome DevTools › Sensors › Location › Manage, add a custom location with Timezone ID `Europe/Lisbon` (and later `Asia/Tokyo`, `America/Los_Angeles`, `America/Chicago`), then pick it in Sensors › Location. Or open a Playwright context with that `timezoneId`. Reload after changing it unless the case says not to.
6. **Expected values:** the table below assumes both zones are on summer time (Lisbon is Chicago + 6 hours). In the weeks when only one has changed clocks (March, late October to early November), Lisbon is Chicago + 5 hours; shift every Lisbon value by an hour.

   | Item | Chicago time | Lisbon time |
   | --- | --- | --- |
   | Evening card | Tuesday's column, 8:30 PM | Wednesday's column, 2:30 AM |
   | Morning card | Thursday's column, 10:00 AM | Thursday's column, 4:00 PM |
   | Week range | Aug 17 – 23 style, Monday to Sunday in Chicago | The same week, Monday to Sunday in Lisbon |
   | Today's column | Today in Chicago | Today in Lisbon (the next day once Chicago passes 6:00 PM) |
   | Now line | At the current Chicago time | At the current Lisbon time |
   | Subline "N sessions · M today" | Today counted in Chicago | Today counted in Lisbon |

7. **Theme and widths:** Light and Dark; desktop at 1440×900; a phone at 390×844.

## 2. Part 1: Zones match (this PR)

Browser zone **America/Chicago**. Open the dashboard as the coach.

**Pass:**
- No chip anywhere on the week grid; the header looks as it did before this feature.
- Every time matches the Chicago column of the table.

## 3. Part 2: Browser in Lisbon (this PR)

Browser zone **Europe/Lisbon**. Open the dashboard as the coach.

The first visit from Lisbon shows the one-time prompt; answer **Keep Chicago time** to continue (Part 11 covers it).

### Case 2.1: the chip

**Pass:**
- On desktop the chip sits after the week's date range, vertically centered on it, reading **Showing Chicago time** with a globe and a chevron, on the gray fill.
- Its screen reader name is "Time zone: showing Chicago time".
- Every time on the dashboard matches the Chicago column.

### Case 2.2: the menu

Click the chip.

**Pass:**
- A dropdown titled **Show times in** opens below the chip, and the chip takes the brand tint while it's open.
- Rows: **Chicago time** (checked, "Your time zone" with the current Chicago time), **Lisbon time** ("Where you are now" with the current Lisbon time, then "This device only, until you are back on Chicago time"), and a link **Change my time zone to Lisbon**.

### Case 2.3: switching to Lisbon and back

Choose **Lisbon time**.

**Pass:**
- The menu closes; the chip reads **Showing Lisbon time** and keeps the brand tint.
- Every time on the dashboard moves at once to the Lisbon column of the table: both cards, Today's column, the now line, the subline, the Today's Briefing panel.
- No loading state shows: the cards never disappear, the day columns don't blank, and the week doesn't slide.

Open the chip and choose **Chicago time**.

**Pass:** everything returns to the Chicago column, again without a loading state or a slide, and the chip goes back to the gray fill.

### Case 2.4: paging is unchanged

With Lisbon time showing, page to next week and back.

**Pass:** each new week slides in from its side, and loads as it did before this feature. The chip stays and still reads Showing Lisbon time.

## 4. Part 3: Day boundary (this PR)

Browser zone **Europe/Lisbon**, Lisbon time showing. Best run on a Tuesday between 6:00 PM and midnight Chicago time.

**Pass:**
- The Evening session sits in Wednesday's column at 2:30 AM, not Tuesday's.
- Today's column is Lisbon's today, which is already Wednesday after 6:00 PM in Chicago.
- The now line is in Lisbon's today at the current Lisbon time.
- Switch to Chicago time: the Evening session returns to Tuesday, Today's column to Chicago's today, and the now line with it.

## 5. Part 4: The override ending (this PR)

1. Lisbon time showing. Change the emulated zone to **America/Chicago** and reload.
   **Pass:** the chip is gone and times are in Chicago. Change back to Lisbon and reload: the chip reads **Showing Chicago time** (the earlier switch to Lisbon doesn't come back).
2. Choose Lisbon time, then change the emulated zone to **Asia/Tokyo** and reload.
   **Pass:** the chip reads **Showing Chicago time**, and the menu offers **Tokyo time**, not Lisbon.
3. Back in Lisbon with Lisbon time showing, open the menu and pick **Chicago time**.
   **Pass:** the chip returns to the gray fill and stays on Chicago after a reload.

## 6. Part 5: Two tabs, reload, logout (this PR)

1. Open the dashboard in two tabs, Lisbon browser zone. Switch to Lisbon time in the first.
   **Pass:** the second tab follows to Lisbon time without a reload.
2. Reload.
   **Pass:** Lisbon time is still showing.
3. Log out and back in as the coach.
   **Pass:** the choice is kept for this person on this device. Log in as the coachee in the same browser: the coachee's choice is their own, not the coach's.

## 7. Part 6: Scheduling under the override, against the real backend (this PR)

Browser zone **Europe/Lisbon**, Lisbon time showing, as the coach. For each case, schedule from **Schedule session**, then read the result back with Lisbon time showing **and** with Chicago time showing.

| Case | Pick in Lisbon | Read back in Lisbon | Read back in Chicago |
| --- | --- | --- | --- |
| 6.1 One-off | Next Wednesday, 3:00 PM | Wednesday, 3:00 PM | Wednesday, 9:00 AM |
| 6.2 Weekly, one day near midnight | Weekly on Tuesday, 1:00 AM | Every Tuesday, 1:00 AM | Every Monday, 7:00 PM; the series' rule says Monday |
| 6.3 Weekly, two days | Weekly on Monday and Thursday, 10:00 AM | Mondays and Thursdays, 10:00 AM | Mondays and Thursdays, 4:00 AM |
| 6.4 Biweekly, one day | Every 2 weeks on Wednesday, 4:00 PM | Every other Wednesday, 4:00 PM | Every other Wednesday, 10:00 AM |
| 6.5 Biweekly, blocked | Every 2 weeks on Monday and Wednesday, 1:00 AM (Monday's falls on Sunday in Chicago, the week before; Wednesday's stays in the same week) | The dialog says "Switch to Chicago time to set this repeat." and Confirm is disabled | |
| 6.6 Monthly | Monthly on the 28th, 11:00 AM | The 28th, 11:00 AM | The 28th, 5:00 AM |
| 6.7 End date | Weekly on Friday, 2:00 PM, ending in four weeks | Fridays at 2:00 PM, last one on the picked end date | Fridays at 8:00 AM, last one on the same date |

**Pass:** each session lands on the picked day and time in Lisbon, and the series' rule (as the series view and the emails' rule read) is in Chicago. Cancel each series afterwards.

## 8. Part 7: Due dates under the override (this PR)

Browser zone set as each case says, with that zone's time showing.

1. An action due this Friday (set in Chicago). Read it from **America/Los_Angeles** and from **Europe/Lisbon**.
   **Pass:** it reads Friday in both.
2. Pick a due date of next Monday in Los Angeles, then one in Lisbon. Read each back with Chicago time showing.
   **Pass:** each reads next Monday in Chicago.
3. An action due today. Around Chicago's midnight, read it in Lisbon (where it's already tomorrow).
   **Pass:** it turns overdue at Chicago's midnight, not Lisbon's.
4. Open the Due tab, note its set of actions, switch between Lisbon and Chicago time.
   **Pass:** the Due tab's set is unchanged.

## 9. Part 8: Browser reporting UTC (this PR)

Firefox with `privacy.resistFingerprinting` on (the browser reports UTC), or a Playwright context with `timezoneId: "UTC"`.

**Pass:** no chip; times are in Chicago.

## 10. Part 9: Phone, Dark, keyboard, screen reader (this PR)

1. Phone at 390×844, Lisbon browser zone.
   **Pass:** the chip sits on its own line under the title and range, above the subline. Tapping it opens a bottom sheet titled **Show times in**; choosing **Lisbon time** closes the sheet; the Evening session shows at 2:30 AM on Wednesday's agenda.
2. Dark theme: the chip's fill, the brand tint, the menu and the sheet all read clearly.
3. Keyboard on desktop: Tab reaches the chip, Enter opens the menu, arrows move between rows, Enter chooses, Escape closes and returns focus to the chip.
4. Keyboard in the sheet: Tab reaches the selected row, arrow keys move between the two rows, Enter chooses.
5. Screen reader: the chip reads "Time zone: showing Chicago time", the rows read as radio buttons with their detail, and the sheet as a dialog named "Show times in".

## 11. Part 10: The OS zone changing with the app open (this PR, by hand)

Run each step in Chrome, Firefox and Safari, with the coach's profile in Chicago. Steps run in order.

1. **Window left focused:** open the dashboard with the OS zone in Chicago (no chip). Change the operating system's time zone to Lisbon and don't touch the browser.
   **Pass:** the chip **Showing Chicago time** appears within about a minute, without a reload.
2. **Focus:** change the OS zone back to Chicago, switch to another app, then return to the browser window.
   **Pass:** the chip is gone when the window regains focus.
3. **Visibility:** with the dashboard in a background tab, change the OS zone to Lisbon, then show the tab.
   **Pass:** the chip appears when the tab becomes visible.
4. **Baseline:** reload.
   **Pass:** the chip is still there (the browser reports the new zone).

In Chromium, `__tests__/e2e/time-zone.spec.ts` covers only step 2 (focus); the unit tests cover the visibility and minute checks against a mocked zone. Run all four steps by hand in every browser.

Record in the PR, for each browser, which steps passed without a reload.

## 12. Part 11: The one-time prompt

Browser zone **Europe/Lisbon**, the coach's profile in Chicago. Before each case, clear `timezone-display` from localStorage so the pair is unanswered, unless the case says otherwise. The prompt is a toast at the bottom center.

### Case 11.1: first visit

Open the dashboard. Then clear the pair again and open a session page directly by its URL.

**Pass:** on both, the prompt reads **You seem to be on Lisbon time** with a globe, **Use Lisbon time** and **Keep Chicago time**, and no countdown ring. It stays until answered.

### Case 11.2: the answers

Answer the prompt in each of these ways, clearing the pair between them:

1. **Use Lisbon time.** **Pass:** the prompt goes away and the chip reads **Showing Lisbon time**.
2. **Keep Chicago time.** **Pass:** the prompt goes away and the chip still reads **Showing Chicago time**.
3. **Escape.** **Pass:** the prompt goes away; times stay in Chicago.
4. **A tap on the prompt's text.** **Pass:** the prompt goes away; times stay in Chicago.
5. **A swipe sideways** on a phone at 390×844. **Pass:** the prompt slides off; times stay in Chicago.

### Case 11.3: never again for that pair

After answering, reload; open a new tab; log out and back in as the coach.

**Pass:** the prompt never shows again. Change the browser zone to **Asia/Tokyo** and reload: the prompt asks again, about **Tokyo time**.

### Case 11.4: where it waits

1. Log out. **Pass:** no prompt on the sign-in page. Sign in: the prompt shows on the dashboard.
2. With the prompt showing, set DevTools › Network to **Offline** and make a save fail (for example, edit an action), so an error toast shows. **Pass:** the prompt is gone while the error shows. Go back online and dismiss the error: the prompt comes back.
3. With the prompt showing, open the chip's menu and choose **Chicago time**. **Pass:** the prompt goes away and doesn't come back after a reload.

### Case 11.5: phone

Phone at 390×844.

**Pass:** the prompt shows the same text as on desktop, with nothing cut off. **Use Lisbon time** moves the chip to **Lisbon time**.

## 13. Part 12: added with the session page

The meta line under a session's title reads `Coach / Coachee · <date and time> <chip>`, with the countdown after it when one runs. The date and time carry no zone abbreviation.

### Case 12.1: the chip, zones matching

Browser zone **America/Chicago**. Open the Morning session as the coach.

**Pass:**
- Right after the time sits a small chip reading **Chicago time** with a globe and a chevron, on the gray fill. Its screen reader name is "Time zone: showing Chicago time".
- No "CDT" or "CST" anywhere on the line.
- Clicking the chip opens **Show times in** with only **Chicago time** (checked, "Your time zone") and **Change my time zone**, which goes to the profile page.

### Case 12.2: the chip, zones differing

Browser zone **Europe/Lisbon**. Open the Morning session.

**Pass:**
- The chip reads **Chicago time** on the gray fill.
- Its menu has **Chicago time** (checked), **Lisbon time**, and **Change my time zone to Lisbon**, as on the week grid.
- Choose **Lisbon time**: the chip reads **Lisbon time** with the brand tint, and the time on the line moves to Lisbon (4:00 PM). Choose **Chicago time** to go back: gray fill, 10:00 AM.

### Case 12.3: the wording

Read each session below with Chicago time showing, then with Lisbon time showing (Lisbon browser zone). The date is never followed by a zone name.

| Session | Reads |
| --- | --- |
| Upcoming, later today | `Today, Aug 18 at 2:30 PM` |
| Upcoming, another day this year | `Scheduled for Aug 20 at 2:30 PM` |
| Under way (the countdown reads "min left" or "min over") | `Today, Aug 18 at 2:30 PM`, or the date alone (`Aug 17 at 11:30 PM`) when it started on an earlier day |
| Ended | `Held Aug 11 at 2:30 PM` |
| Held last year | `Held Aug 11, 2025 at 2:30 PM`: the year follows the date |
| Canceled | The date alone, with no "Today", "Scheduled for" or "Held" |

**Pass:** each session reads as in the table, in the date and time of the zone showing. "Today" and "this year" follow the zone showing too.

### Case 12.4: a day that differs between the zones

Best run on a Tuesday afternoon in Chicago. Open the Evening session (Tuesday 8:30 PM Chicago, Wednesday 2:30 AM Lisbon), Lisbon browser zone.

**Pass:**
- With Chicago time showing: `Today, <Tuesday's date> at 8:30 PM`.
- With Lisbon time showing: `Scheduled for <Wednesday's date> at 2:30 AM`. No "Today", since it is still Tuesday in Lisbon until 6:00 PM Chicago time.

### Case 12.5: phone

Phone at 390×844, Lisbon browser zone. Open the Morning session, then one under way.

**Pass:**
- The date and time sit on their own line under the names, and the chip stays on that line, right after the time; it never wraps alone onto the next line.
- When a countdown runs, it takes the line below.
- Tapping the chip opens the bottom sheet **Show times in**; choosing **Lisbon time** closes it, and the line shows the Lisbon time beside the tinted chip.
- Dark theme: the chip's fill and tint read clearly beside the muted time.

## 14. Part 13: added with the user menu

The account menu (the avatar at the top right) has a **Time zone** row directly under **Appearance**.

### Case 13.1: zones match

Browser zone **America/Chicago**. Open the account menu.

**Pass:**
- One row: a globe, **Time zone**, then **Chicago** at the right and a small chevron. No gray block, no second line.
- Choosing it opens the profile page with the **Time Zone** field focused and scrolled into view. Nothing is changed or saved.

### Case 13.2: zones differ

Browser zone **Europe/Lisbon**. Open the account menu.

**Pass:**
- The row and a second line share one gray block. The second line reads **You are in Lisbon**, starting under the "Time zone" text, not under the globe, with no globe of its own.
- At the right of the second line, an underlined **Change in profile** opens the same page with the **Time Zone** field focused and **Lisbon** picked, not yet saved. Leaving without **Save Profile** keeps Chicago.
- Choosing the **Time zone** row itself opens the page with the field focused, still on **Chicago**.

### Case 13.3: unknown browser zone

Browser reporting UTC, as in Part 8.

**Pass:** the single row, as in Case 13.1, with no block and no second line.

### Case 13.4: keyboard

Browser zone **Europe/Lisbon**. Open the account menu with the keyboard and arrow down.

**Pass:** the **Time zone** row and **Change in profile** are separate stops, in that order; Enter on either opens the profile page with the **Time Zone** field focused (**Change in profile** also picks Lisbon). A screen reader names the row "Time zone Chicago" and the second link "Change in profile".

### Case 13.5: the chip's link

Browser zone **Europe/Lisbon**. On the dashboard, open the chip and choose **Change my time zone to Lisbon**.

**Pass:** the profile page opens with the **Time Zone** field focused and **Lisbon** picked, not yet saved. **Save Profile** moves the profile to Lisbon; the chip and prompt then go away.

### Case 13.6: the profile's zone list

Browser zone **Europe/Lisbon**. Set the coach's saved time zone to **America/Indiana/Knox** (through the API or another browser), then open the profile page.

**Pass:** the **Time Zone** field shows **Knox** with its offset, not a blank field. Its list holds **Knox** and **Lisbon** once each, in order with the other zones.

## 15. Part 14: added with the labels

While Lisbon time is showing on a Chicago profile, the places that show or take a session time say so: a globe and **Lisbon time**, joined to their line by a middle dot.

### Case 14.1: override on

Browser zone **Europe/Lisbon**, Lisbon time showing, as the coach, desktop.

**Pass:**
- **Next session** card: the label line reads **Next session · Lisbon time**. The two task cards beside it show no label.
- **Your tasks today** › **Work through them**: the rail header reads **Today · N remaining · Lisbon time**.
- **Schedule session** › When step: the **Time** line reads **Time · Lisbon time**. The same on the When step of **Reschedule…** from a week grid card's menu.
- Week grid cards, task card rows and action due dates show no label.

### Case 14.2: override off

Choose **Chicago time** from the week grid chip.

**Pass:** every label in Case 14.1 is gone, except the **Time** line, which reads **Time · Your time zone** while the browser's zone differs from the profile's. With the browser back in **America/Chicago**, the **Time** line has no label.

### Case 14.3: the Prepare pill dialog

Lisbon time showing. On the week grid, open a session's **Prepare** pill, then narrow the window until the dialog's rail is at its narrowest.

**Pass:** the rail header shows the person's name, then the date and time **· Lisbon time**. When the line runs out of room, **· Lisbon time** wraps as one piece under the date and time; the name and the date never overlap it.

### Case 14.4: phone Move sheet

Phone at 390×844, Lisbon time showing. On the day agenda, tap a session card's **Move**.

**Pass:** the sheet's **Time** line reads **Time · Lisbon time**. With Chicago time showing, it reads **Time · Your time zone**.

### Case 14.5: the Repeat step's note

Lisbon time showing. **Schedule session**, pick a person and a time, then go to the Repeat step.

**Pass:**
- With **Weekly** chosen, a globe and **Keeps its time in Chicago time** sit directly under the frequency chips.
- Choosing **Doesn't repeat** removes it; choosing a repeat again brings it back.
- With Chicago time showing, no note with any frequency.

## 16. Part 15: added with the other person's time

The When step reads the picked time on the other person's clock when it differs from the times shown.

**Needs** a backend that sends each participant's zone (refactor-platform-rs#589 or later). Set the coachee's profile zone to **Europe/London**; put it back afterwards.

### Case 15.1: their clock differs

Browser zone **America/Chicago**, as the coach, desktop. **Schedule session**, pick the coachee, then a day and **3:15 PM**.

**Pass:**
- Under the time field, a globe and **9:15 PM for** the coachee's first name (**8:15 PM** in the weeks when only one zone has changed clocks).
- Pick **9:00 PM**: it reads **3:00 AM** with the next day's short name first, e.g. **Wed 3:00 AM for …**.
- Pick another time or day: the line follows. Before a time is picked, there's no line.
- The same on the When step of **Reschedule…** from one of the coachee's week grid cards.

### Case 15.2: their clock reads the same

Set the coachee's zone back to **America/Chicago** and reload.

**Pass:** no line under the time field. With Lisbon time showing (browser in **Europe/Lisbon**), the line comes back and reads the Chicago time, e.g. **9:15 PM** picked reads **3:15 PM for …**.

### Case 15.3: phone

Phone at 390×844, coachee in **Europe/London**. **Schedule session** to the When step and pick a time.

**Pass:** the line sits directly under the time field, on one line, above the bottom bar.
