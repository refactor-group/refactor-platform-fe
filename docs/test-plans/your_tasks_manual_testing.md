# Test Plan: Manually Testing the Your Tasks Cards and Dialog

This plan checks the two Today's Briefing cards, **Your tasks today** and **Your tasks this week**, the work-through dialog they open, and the week grid's readiness rule and Prepare pill.

Each part names the PR that delivers it. Run a part once its PR is on the branch under test. The card controls and the settle (Cases 3.16 and 3.17) need PR 3.

Results go in the PR, not in this plan.

The automated coverage is listed in the Tests section of `docs/implementation-plans/your-tasks-cards.md`. This plan is the real-backend pass on top of it.

## 1. Prerequisites

1. **Backend:** run the backend with the **ActionReviews** migration and endpoint (`POST /actions/{id}/review`, and `viewer_last_reviewed_at` on every action read) on `:4000`, with email off: `RESEND_API_KEY=` and `SESSION_REMINDER_EMAIL_TEMPLATE_ID=` both blank. Until it merges, check out its branch in `refactor-platform-rs` and run its migrations up; once it merges, run `main`. Parts A and D's Prepare cases don't need it.
2. **Frontend:** check out the branch under test and run `npm run dev` on `:3000`.
3. **Logins** (`PW_*_LOGIN_*` in `.env.local`). Clear cookies and localStorage between logins.
   - **Coach:** coaches several people, including the coachee below, and can schedule sessions. The viewer in every case unless the case says otherwise.
   - **Coachee:** coached by the coach. Used to add topics as "the other person", and to see the feature from the coachee side. In the seed this is person **A**.
4. **Time zone:** set the coach's and the coachee's profile time zone to one that differs from the machine's, for example profile America/Chicago and OS Europe/London. "Today", "tomorrow" and every time below are in the profile zone.
5. **Seed the coach's current organization** relative to the current week (Monday to Sunday, profile zone). Run on a Monday to Thursday, so that two later days remain this week. Times are relative to when you start; start before about 1:00 PM, or shift every today session so all four are still ahead.

   **Sessions**

   | Person | Session | Topics | Role in the plan |
   | --- | --- | --- | --- |
   | **A** (coachee login) | Today, about 2 hours from now. One earlier session last week, on the earliest day possible | 2 topics added by A, after the coach last opened this session (or never opened) | Review, "Review 2 new topics" |
   | **B** | Today, about 3 hours from now. One earlier session last week | None | Set, "No topics yet" |
   | **C** | Today, about 4 hours from now. One earlier session last week | 1 topic added by the coach | Ready, with an action |
   | **G** | Today, about 5 hours from now, **and** a second session on day **X** (below) at 1:00 PM. One earlier session last week | None on today's; 1 topic added by the coach on day X's | Two sessions in one relationship |
   | **D** | Day **X** at 10:00 AM, where X is a day after tomorrow and no later than Sunday. One earlier session last week | None | This week, Set |
   | **F** | Tomorrow at 2:00 PM. One earlier session last week | None | This week, a second day |
   | **H** | Last week only. Nothing this week, and nothing next Monday | | No session in either window |
   | **J** | Next Monday at 9:00 AM, and nothing else this week | None | Sunday case, and a session in another week |

   The coach must have no other sessions this week or next Monday, so the counts below hold.

   **Actions**, all created at that person's session last week. Create A's (A1 to A7) logged in as **A**, in that order, and the rest as the coach.

   | Person | Action | Assignees | Status | Due | Goal | The coach's review | Expected for the coach |
   | --- | --- | --- | --- | --- | --- | --- | --- |
   | A | **A1** | Coach | Not started | 2 days ago | Linked to one of A's goals | Never | Overdue; today card, amber |
   | A | **A2** | Coach | In progress | Today | None | Never | Due today; today card, amber |
   | A | **A3** | Coach | Completed | Yesterday | | Never | Today card; never amber |
   | A | **A4** | Coach | On hold | Yesterday | | Reviewed | In the Due set but reviewed; on neither card, a done step in the dialog |
   | A | **A5** | A only | Not started | Yesterday | | Never | Today card: the set follows the Due tab, not who is assigned |
   | A | **A6** | Coach | Not started | Two days before last week's A session | | Never | Fell due before the previous session; neither card |
   | A | **A7** | Coach | Not started | Yesterday | | Changed since reviewed | Today card, with the Changed marker |
   | C | **C1** | Coach | Not started | Yesterday | | Never | Overdue; today card |
   | D | **D1** | Coach | Not started | Day X | | Never | Due later, not overdue; week card, muted |
   | G | **G1** | Coach | Not started | Today | | Never | Claimed by both G sessions; today card only |
   | H | **H1** | Coach | Not started | Yesterday | | Never | No window session; neither card |

   **Review states.** A user's own writes count as reviewing (the contract's rule 3), so the coach has reviewed every action they created. Set the coach's states once every action exists:
   1. Delete the coach's review markers for C1, D1, G1 and H1 from the ActionReviews table (its name is in the backend migration; one row per user and action). A1 to A7 have no coach marker yet, since A wrote them.
   2. As the coach, mark A4 and A7 reviewed: in DevTools on the dashboard, `fetch("http://localhost:4000/actions/{id}/review", { method: "POST", credentials: "include", headers: { "X-Version": "1.0.0" } })` for each.
   3. As A, edit A7's body (add " (edited)"). A7 is now changed since the coach reviewed it.

   Every action A wrote is reviewed by A.

   **Reset reviews.** A review can't be undone in the UI. To restore the seed after a case that reviews or edits actions, delete every coach marker on A1 to A7, C1, D1, G1 and H1, then repeat steps 2 and 3. Restore any status, due date or assignee the case changed first, since those writes review the action too.

   With this seed, the coach sees:
   - **Today card:** 10 tasks in 4 sessions: "10 due before today's sessions". Rows A ("Review 2 new topics and 5 actions due"; 6 tasks: Review, A1, A2, A3, A5, A7), B ("No topics yet"; 1), C ("Topics ready · Review 1 action due"; 1), then "+1 more session" (G, "No topics yet · Review 1 action due"; 2).
   - **This week card:** 3 tasks: "3 due before this week's sessions". Rows F ("No topics yet"; 1), then D ("No topics yet · Review 1 action due"; 2). G's day-X session is Ready with no tasks, so it has no row.
   - **Coachee side (A logged in):** A's topics on today's session are A's own, so they're Ready, and A wrote every action in the relationship, so A has reviewed them all. A's today card has no row for the session with the coach.

   **Variants**, made by rescheduling or canceling from the week grid's card menu, then restored:
   - **One week day:** move F to day X. The week card reads "{N} due before {weekday}'s sessions", with X's weekday.
   - **One week session:** cancel F, and move G's day-X session into next week. D is then the only session this week, and the week card reads "{N} due before {weekday}'s session". Every session in the window counts, Ready ones included, so G's day-X session must leave too. Restore both before Case 3.11 and section 4.
   - **Starting soon:** reschedule B to start 5 minutes from now, for Cases 3.15 and 4.16.
   - **Back to Review:** to return a session to Review after the coach has viewed it, log in as A and add a topic to it.
   - **One new topic:** as the coach, open A's today session page (this records the view). Then, as A, add one topic. A's row reads "Review 1 new topic".
6. **The Sunday setup.** Run on a Sunday, or make "today" Sunday in the profile zone without touching the machine clock:
   - On a Saturday, set the coach's profile time zone to one where it is already Sunday, for example Pacific/Kiritimati (UTC+14) when it is Saturday afternoon or later in Europe or the Americas. Reload the dashboard and confirm the briefing date reads Sunday.
   - Seed relative to that zone: J's session is then on "tomorrow", Monday, at 9:00 AM in that zone. Restore the profile zone afterwards.
7. **Theme:** run every visual case in both Light and Dark (avatar menu › Appearance).
8. **Widths:** 1440×900, 1100 wide (two by two), 760 wide (stacked), and a phone at 360×740.
9. **Reduced motion:** macOS System Settings › Accessibility › Display › Reduce motion, or DevTools › More tools › Rendering › "Emulate CSS media feature prefers-reduced-motion: reduce".
10. **Forcing an error or slow load:** DevTools › Network › Block request URL, or throttle to Slow 3G. Remove the block afterwards.

## 2. Part A (PR 2): readiness in the week grid

### Case 2.1: no topics shows Prepare

Open the dashboard as the coach and find B's card in the week grid.

**Pass:** B's card shows the **Prepare** pill.

### Case 2.2: only the viewer's own topics shows Ready

Find C's card.

**Pass:** C's card shows **✓ Ready**.

### Case 2.3: unseen topics from the other person show Prepare

Find A's card. A has 2 topics, added by A, that the coach hasn't viewed.

**Pass:**
- A's card shows **Prepare**, not Ready, even though it has topics. This is the new behavior.
- It reads "2 topics".

### Case 2.4: opening the session page records the view

1. Open A's session page from the card body.
2. Return to the dashboard.

**Pass:**
- A's card now shows **✓ Ready**, without a reload.
- In DevTools › Network, opening the session page sent `POST /coaching_sessions/{A's id}/view`.

Restore A to Review (prerequisite 5, Back to Review) before section 3.

### Case 2.5: past and under way

**Pass:**
- Every session from last week shows **Done**.
- Reschedule B to have started 5 minutes ago. Its card keeps its live look and shows Prepare (it has no topics), not Done. Clicking the pill opens B's session page.
- Restore B.

## 3. Part B (PR 2): the two cards

### Case 3.1: placement

Open the dashboard as the coach at each width.

**Pass:**
- **1440:** four equal columns in Today's Briefing: Next session, the goals card, Your tasks today, then Your tasks this week. 16px gaps. All four are the same height.
- The goals card has the same shadow as the two Your tasks cards (its error state, like theirs, has none).
- **1100:** two by two. Next session and goals on top; Your tasks today and Your tasks this week below.
- **760 and 360:** one column, in the order Next session, goals, Your tasks today, Your tasks this week.

### Case 3.2: the goals card in its new slot

Check the goals card at 1440 (second column), 1100 (top right) and 360 (second, stacked).

**Pass:**
- The "{Name}'s active goals" label and the health badge don't overlap. A long label wraps rather than running under the badge.
- Goal rows, their progress rings and text don't overlap or truncate mid-word, and nothing scrolls sideways.
- At 360 and at 1440, check three states:
  - **Loading** (Slow 3G, reload): static placeholders, at full height.
  - **Empty** (make B the next session by moving A, then confirm B's session has no goals): its empty copy fits without clipping.
  - **Error** (block the `goal_progress` request): "Couldn't load your goals" with Try again, fully visible.

### Case 3.3: today headline and rows

**Pass:**
- Label "Your tasks today".
- Headline "10 due before today's sessions".
- Three rows, in start order: A, B, C. Then "+1 more session", underlined and muted.
- Each row shows, left to right: a 28px avatar; the first name, then " · " and the start time, as in "{A} · 2:30 PM", with the time muted; the summary on a second line, wrapping between parts and never ending in an ellipsis; a chevron at the right.
- Summaries: A "Review 2 new topics and 5 actions due"; B "No topics yet"; C "Topics ready · Review 1 action due".
- The button at the bottom reads "Work through them".

### Case 3.4: today headline for one session

Cancel B, C and G's today session.

**Pass:**
- The headline reads "6 due before today's session" (A's Review task, A1, A2, A3, A5 and A7).
- One row, A, and no "more" line.

Restore B, C and G.

### Case 3.5: summary parts and counts

**Pass:**
- "No topics yet": B.
- "Review {n} new topics": A ("Review 2 new topics").
- "Review 1 new topic": run the One new topic variant; A's row reads "Review 1 new topic and 5 actions due".
- "Topics ready": C.
- "and {n} actions due": A ("and 5 actions due"). A4 isn't counted: the coach reviewed it.
- "Review 1 action due": C.
- The headline count equals the rows' tasks added up: one for each "No topics yet" or "Review new topic(s)" part, plus each action count. With the seed: A 6, B 1, C 1, G 2, so 10.
- The action counts are the unreviewed actions only: an action counts whatever its status (A3 is Completed) and whoever is assigned (A5 is A's).

### Case 3.6: amber

**Pass:**
- A's "and 5 actions due" and C's "Review 1 action due" are amber (A1 and C1 are overdue, and open). The rest of each summary is muted.
- **Amber ignores completed actions:** open the dialog and press Mark reviewed on A1, A2, A5 and A7, then close it. A's row reads "Review 2 new topics and 1 action due" (A3), muted: A3 is Completed, so it never turns the line amber, though its due date has passed.
- On the this week card, D's "Review 1 action due" is muted (D1 is due on day X, not overdue and not today).
- Reset reviews.

### Case 3.7: button label for one task

Cancel B, C and G's today session, and open A's session page so A is Ready. In the dialog, press Mark reviewed on A1, A2, A3 and A5, then close it.

**Pass:**
- "1 due before today's session", one row "Topics ready · Review 1 action due" (A7), and the button reads "Work through it".
- Mark reviewed on A7 in the dialog and close it: the today card shows the empty state (Case 3.10), with no button.

Restore the sessions, Back to Review for A, and Reset reviews.

### Case 3.8: this week headline and rows

**Pass:**
- Label "Your tasks this week".
- **Several days:** "3 due before this week's sessions". Rows F, then D.
- Row times read as "{EEE} {time}": D's row reads like "Thu 10:00 AM", and F's like "Wed 2:00 PM".
- **Several on one day:** move F to day X. "3 due before {X's weekday}'s sessions", for example "Thursday's sessions".
- **One session:** run the One week session variant (cancel F, and move G's day-X session into next week). "2 due before {X's weekday}'s session", for example "Thursday's session".
- **Nothing due:** with the One week session variant still in place, add a topic to D's session as the coach, and press Mark reviewed on D1 in the dialog. A 44px green check, "Nothing else due this week", no line under it and no button.
- Restore F, G's day-X session and D, and Reset reviews.

### Case 3.9: Sunday

Use the Sunday setup (prerequisite 6).

**Pass:**
- Only J matters here; the rest of the seeded week is in the past. The this week card holds only J's Monday session: "1 due before Monday's session", one row "No topics yet" with the time "Mon 9:00 AM".
- The label still reads "Your tasks this week".
- The Next session card shows J's Monday session too ("Tomorrow with {J} at 9:00 AM").

### Case 3.10: nothing due today

1. As the coach, add a topic to B's and G's today sessions, open A's session page, and press Mark reviewed on every action step in the dialog (A1, A2, A3, A5, A7, C1 and G1).
2. Look at the today card.

**Pass:**
- A 44px green check, "Nothing due today", then "You're ready for today's sessions.".
- Cancel all of today's sessions but A: the line reads "You're ready for today's session.".
- Cancel A too: "Nothing due today" with no line under it.
- In every case there's no button.

Restore everything (Back to Review for A, and Reset reviews).

### Case 3.11: one card per action, and actions on neither card

**Pass:**
- **G1** shows on the today card only: G's today row reads "No topics yet · Review 1 action due". G's day-X session doesn't count it, and G1 appears once across both cards.
- **H1** (no session for H in either window) is on neither card. On the Actions page, it is listed as overdue.
- **A6** (fell due before the previous session) is on neither card.
- **A3** (completed, never reviewed) is on the today card, under A. **A4** (on hold, reviewed) is on neither card.
- **A5** (assigned to A only) is on the coach's today card, under A.
- **A session with all its actions reviewed and Ready topics has no row:** in the dialog, press Mark reviewed on C1, then close it. C's row settles and leaves (Case 3.17), and the headline drops by 1. Reset reviews.

### Case 3.12: parity with the Due tab

1. Open A's today session page at `?panel=actions&actions=due`.
2. Note the actions listed.

**Pass:**
- The Due tab lists A1, A2, A3, A4, A5 and A7, and not A6.
- Leaving out the one the coach has reviewed (A4), A1, A2, A3, A5 and A7 remain. That is A's "and 5 actions due" on the card.
- A is the earliest session today, so the Next session card shows A. See Case 3.20 for the full cross-check.

### Case 3.13: loading

Throttle to Slow 3G and reload.

**Pass:**
- Each card shows static gray placeholders mirroring its body: the label, two headline bars, three row placeholders and a button bar.
- No spinner and no pulse.
- When data arrives, the card doesn't change height.

### Case 3.14: failed to load

Block `*/users/*/actions*` and reload.

**Pass:**
- Both cards show "Couldn't load your tasks" with a Try again pill. The cards have no shadow.
- Remove the block and click Try again: the card loads without a reload.

### Case 3.15: a session starts

Run the Starting soon variant (B starts in 5 minutes) and leave the dashboard open.

**Pass:**
- Before the start, B is a row and is counted in the headline.
- Within about 30 seconds after B's start time, without a reload, B's row leaves the card and the headline count drops by 1.

Restore B.

### Case 3.16: controls (with PR 3)

**Pass:**
- Clicking A's row opens the dialog on A's first unfinished step, "Review 2 topics".
- Clicking B's row opens it on B's "Add topics".
- "+1 more session" opens it on G's first unfinished step, "Add topics".
- "Work through them" opens it on the first unfinished step in the window, A's "Review 2 topics".
- Each time, the rail holds all of the window's steps, not just that session's.

### Case 3.17: settle (with PR 3)

1. Open B's row. Add a topic and press Mark reviewed. Close the dialog.

**Pass:**
- B's row shows the Ready state for about 1.4s: a green wash, a check where the avatar was, the name in green, "Ready" as the summary, and "Done" at the right.
- It then collapses over about 0.32s. C's row slides up into its place, G becomes the third row, and "+1 more session" goes away.
- With reduced motion on, repeat with C (Mark reviewed on C1 in the dialog): the row disappears at once, with no settle and no collapse.
- Mark reviewed on A1 in the dialog and close it: A's row stays and updates in place to "Review 2 new topics and 4 actions due". It doesn't settle.

Restore B and Reset reviews.

### Case 3.18: Dark, phone, keyboard

**Pass:**
- **Dark:** labels, headlines, row text, the amber action text, the placeholders and the error are all legible. No light-only colors show through.
- **360px:** nothing scrolls sideways. Each row, the "more" line and the button are at least 44px tall.
- **360px rows, both cards:** line 1 is the name alone. Line 2 is the time, then the summary ("Fri 4:30 PM · No topics yet · Review 1 action due"). It may wrap, but only between parts, never inside the time or "Review 1 action due", and it never ends in an ellipsis. No chevron. A settled row reads "Ready" on line 2 after the time and keeps "Done" at the right.
- **Keyboard:** Tab reaches each row, then "+1 more session", then the button, with visible focus rings. Enter on each opens the dialog as in Case 3.16 (with PR 3).

### Case 3.19: the coachee side

Log in as A.

**Pass:**
- A's today card has no row for the session with the coach: A's own topics are Ready, and A has reviewed every action, since A wrote them all.
- As the coach, change A5's due date to today and back to yesterday (this reviews it for the coach, not for A). As A, reload: A's row is back, reading "Topics ready · Review 1 action due", and A5's step in A's dialog shows the Changed pill.

Reset reviews, and as A open the dialog and Mark reviewed A5.

### Case 3.20: the Due tab, the next session card and the dialog agree

As the coach, with the seed restored:
1. Open A's today session page at `?panel=actions&actions=due` and note the actions listed.
2. On the dashboard, note the Next session card's "Actions due" for A's session.
3. Open the dialog from A's row and note the action rows under A.

**Pass:**
- All three list the same actions: A1, A2, A3, A4, A5 and A7. The Next session card's count is 6.
- The cards count the unreviewed ones among them: A's row says "5 actions due" (all but A4), and A4's dialog row already has a check.

## 4. Part C (PR 3): the work-through dialog

Start each case from the restored seed (A back in Review, reviews reset), opening the dialog with "Work through them" on the today card unless the case says otherwise.

### Case 4.1: opening and the rail

**Pass:**
- The rail title is "Your tasks", with "Today · 10 remaining" under it.
- Group headers, each with a small avatar: "{A} · {time}", "{B} · {time}", "{C} · {time}", "{G} · {time}", in start order.
- Rows under A: "Review 2 topics", then A1, A3, A4, A5, A7 and A2 by body (oldest due first, ties by creation). Under B: "Add topics". Under C: C1's body. Under G: "Add topics", then G1's body.
- Long action bodies sit on one line, truncated.
- Every row has an empty circle except A4's, which has a check: the coach reviewed it, so it is done at open and doesn't count as remaining.
- A7's row ends in a 6px accent dot: it changed since the coach reviewed it. No other row has one.
- The position reads "1 of 11": eleven steps, with the four headers not counted.
- Clicking any row goes to that step.
- The next arrow from A's last row goes to B's "Add topics", crossing the group header. The previous arrow comes back.
- Opened from the this week card instead, the header reads "This week · 3 remaining", and headers read like "{F} · {EEE} 2:00 PM".

### Case 4.2: the step list is fixed at open

1. Open the dialog.
2. In another tab, as the coach, create an action at B's last-week session, due today.

**Pass:**
- The open dialog doesn't gain a step, and no row moves or disappears.
- Close and reopen: B's group now holds the new action, with a check (the coach created it, which reviews it).

Delete the new action.

### Case 4.3: Prepare, Review

Go to A's "Review 2 topics" step.

**Pass:**
- Title "Review {A}'s 2 topics". Subline "Today {time}" only, because A is more than an hour away.
- Reschedule A to 30 minutes from now and reopen: the subline reads "Today {time} · in 30 min" (or the current minutes).
- The topic list matches A's session page: the same topics, author badges and "new" marker. Add, edit, remove and reorder all work.
- There are no Open, Discussed or Deferred controls, and no insert-to-notes.
- Below the list, an "Open session" link with the external-link icon.
- Opened from the this week card, a Prepare subline reads like "Thu 10:00 AM".

### Case 4.4: Prepare, Set

Go to B's "Add topics" step.

**Pass:**
- Title "Add topics for {B}".
- The list is empty, reading "No topics yet. Add what you want to cover with {B}."
- Mark reviewed is disabled.
- Type a topic into the add field without pressing Add: Mark reviewed becomes enabled.
- Press Mark reviewed: the topic is added, and the step shows done.

### Case 4.5: adding a topic doesn't finish the step

Go to G's "Add topics" step. Add a topic with the Add button (or Enter).

**Pass:**
- The topic appears in the list.
- The step stays open: its circle stays empty, the remaining count doesn't change, and Mark reviewed is enabled.
- The step finishes only when Mark reviewed is pressed.

### Case 4.6: Mark reviewed on a topics step

On A's "Review 2 topics" step, press Mark reviewed.

**Pass:**
- A's "Review 2 topics" row's circle becomes a check, and the lead is empty: only the position and the arrows remain.
- The remaining count drops by 1.
- After about 600ms, the dialog moves to A1's step.
- Close the dialog: A's week grid card shows **✓ Ready** and A's row reads "Topics ready · Review 5 actions due".
- Open A's session page: its topics are no longer marked new.

### Case 4.7: leaving a Prepare step doesn't mark topics seen

Restore A (Back to Review). Open the dialog on A's "Review" step, then go to another step without pressing Mark reviewed. Close the dialog.

**Pass:**
- A's row still reads "Review {n} new topics", and A's week grid pill still shows **Prepare**.
- No `POST /coaching_sessions/{id}/view` was sent.

### Case 4.8: Enter

On B's "Add topics" step:

**Pass:**
- Type a topic and press Enter in the add field: the topic is added. The step isn't confirmed and stays open.
- Click an empty part of the pane (outside any field, button or link) and press Enter: the step is confirmed, as with Mark reviewed.

### Case 4.9: Action due

Go to A1's step.

**Pass:**
- The title is A1's body, wrapping to at most three lines.
- Subline "Action due before today's {time} session with {A}".
- A field card with five rows:
  - **Status:** the status control reading Not started, then "for {n} days", the calendar days since the status last changed ("since today" on the same day, "for 1 day", and "since {MMM d}" past 30 days).
  - **Due:** the action card's date pill (calendar icon, A1's due date, caret), then "2 days overdue" in amber.
  - **Assigned to:** the assignee picker with your avatar and a chevron, then "You". With A also assigned it reads "You and {A's first name}"; with nobody assigned the picker reads "Unassigned" and no names follow. On a phone each picker row is at least 44px tall.
  - **Goal:** the linked goal's title. Clicking it opens that goal in a new tab.
  - **From:** "Session on {MMM d}", the date of last week's A session. Clicking it opens that session with its Actions panel in a new tab.
- On A2's step: Due reads the date with amber "Today". There is no Goal row.
- On A3's step: Status reads Completed, and the lead is still "Mark reviewed": a completed action is a task until it's reviewed.
- On A4's step: the circle is a check and the lead is empty.
- On every action step, the lead is "Mark reviewed", never "Mark completed".
- Opened from the this week card, D1's subline reads "Action due before {weekday}'s 10:00 AM session with {D}".

### Case 4.10: Mark reviewed

On A1's step, press Mark reviewed.

**Pass:**
- A1's circle becomes a check. The lead is empty.
- In DevTools › Network, `POST /actions/{A1's id}/review` was sent, and no action update.
- After about 600ms the dialog moves to A3's step.
- On the Actions page, A1 is still Not started.
- On A3's step (Completed), press Mark reviewed: a check, an empty lead, and A3 stays Completed.
- Close the dialog: A's row reads "Review 2 new topics and 3 actions due".

### Case 4.11: body changes review the step without advancing

On A2's step:

**Pass:**
- Set On hold from the status menu: the circle becomes a check, the lead empties, and the dialog stays on A2.
- Set In progress: the step stays done, with its check and an empty lead. A review can't be undone; the dialog doesn't reopen it.
- On A5's step (still open), change the due date to tomorrow: a check and an empty lead, and the dialog stays. The date pill is still shown, with no amber text.
- On A1's step (still open), open Assigned to, add A, then remove yourself: the circle becomes a check and the lead empties. The names read "{A's first name}". The dialog stays on A1. There is no "Reassigned" or "Nobody is assigned" hint.
- Close and reopen the dialog: A1 is still listed under A, with a check. Removing yourself doesn't take an action out of the set.

Restore A2's status, A5's due date and A1's assignees, then Reset reviews.

### Case 4.12: the next unfinished step wraps

Open the dialog. Click the third row (A2). Confirm A2, then every later step in turn, leaving A's "Review" and A1 open.

**Pass:** after the last step is confirmed, the dialog goes back to A's "Review 2 topics", the first unfinished step.

### Case 4.13: all done

Finish every step.

**Pass:**
- The rail header reads "Today · All done".
- On every step, the lead is "Close". It appears only after the about 600ms advance delay, not at once.
- Close closes the dialog.

### Case 4.14: errors are toasts

1. Block `*/actions/*/review`. On A1's step, press Mark reviewed.

**Pass:**
- An error toast "Couldn't mark this reviewed" with Try again. No banner inside the dialog.
- The step rolls back to open, with an empty circle and Mark reviewed.
- Remove the block and click Try again: it saves, the step shows a check and an empty lead, and the toast goes away.

   Then block `*/actions/*` and, on A2's step, set On hold. **Pass:** "Couldn't update the action" with Try again, and the step rolls back to open.

2. Block `*/coaching_sessions/*/topics`. On B's step, type a topic and press Add.

**Pass:** an error toast "Couldn't add the topic". The typed text stays in the field. Remove the block and click Try again: the topic is added.

3. Block `*/coaching_sessions/*/view`. On B's step, press Mark reviewed.

**Pass:** an error toast "Couldn't mark this reviewed". The step stays open. Remove the block and click Try again: it saves.

4. Block `*/coaching_sessions/*/topics/*`. On A's step, edit a topic's text and save it.

**Pass:** an error toast "Couldn't update the topic". The edit rolls back. Remove the block and click Try again: the edit saves.

5. Cause two failures in a row, then one success.

**Pass:** only one toast shows at a time, and the success dismisses it.

### Case 4.15: removed elsewhere

Open the dialog. In another tab, as the coach, cancel G's today session and delete C1.

**Pass:**
- G's steps and C1's step stay in the rail and count as done (checks).
- Each reads "This no longer needs you." in muted text where the body would be.
- Those steps show no topic list or fields, and the footer lead is empty.

Restore G's session and C1.

### Case 4.15b: the Changed marker

**Pass:**
- On A7's step, a "Changed" pill sits beside the subline, in the accent tint of the topics' "New" marker. A1's step has no pill: A1 was never reviewed, so it is simply due.
- Press Mark reviewed on A7: the pill and A7's rail dot go once the step shows its check.
- Press Mark reviewed on A1 and stay on the step. In another tab, as A, edit A1's body. Without a reload, A1's step reopens: the circle is empty, the lead is "Mark reviewed", the "Changed" pill shows and A1's rail row ends in the accent dot.
- On a status change instead of Mark reviewed (A1 again, after A edits it once more), the pill and dot clear the same way.

Reset reviews.

### Case 4.16: a session starts while the dialog is open

Run the Starting soon variant and open the dialog before B starts. Wait until B has started.

**Pass:**
- B's step stays, unchanged, and still counts as remaining.
- Its body keeps working: you can add a topic and press Mark reviewed.

### Case 4.17: closing

**Pass:**
- The Close button, Escape and a click on the scrim each close the dialog, with no confirmation.
- Type text into an add field, don't add it, close and reopen: the text is gone.
- "Open session", the Goal link and the From link each show the external-link icon and open in a new tab. The dialog stays open on the same step.
- Going back to the dashboard: the dialog doesn't reopen.

### Case 4.18: keyboard and screen reader

Turn on VoiceOver (Cmd+F5).

**Pass:**
- Tab order: the rail rows, the pane body, the confirm, previous, next, then Close.
- When the step changes, focus moves to the step title, and VoiceOver reads it.
- Confirm a step: VoiceOver politely announces the new remaining count.
- Each group is read as a list named "{first} · {time}".
- Circles and the header avatars are not read.

### Case 4.19: phone

At 360×740:

**Pass:**
- The dialog is full screen, with the top bar "Your tasks · {k} of {n}".
- The rail header line ("Today · {n} remaining") sits above the step title.
- The footer on a step not done is the back arrow, the confirm at full width, then the next arrow. On a done step, the two arrows alone.
- A 20px mark sits before the step title: an empty circle while the step is not done. VoiceOver reads the title with "Not done".
- Press Mark reviewed: the mark becomes the green check disc and VoiceOver reads "Done". The top bar's position has no check beside it.
- Topic rows and field card rows are at least 48px tall.
- Nothing scrolls sideways.

### Case 4.20: Dark

**Pass:** the rail, group headers, circles and checks, the rail's changed dot, the "Changed" pill, the field card, the amber due text and the toasts are all legible. No light-only colors show through.

### Case 4.21: Prepare topics loading

Throttle to Slow 3G (or block `*/coaching_sessions/*/topics`, then remove the block once the dialog is open). Open the dialog and go to B's "Add topics" step.

**Pass:**
- While the topics load, the step body shows three placeholder rows.
- No spinner.
- Then the list appears, here the empty text "No topics yet. Add what you want to cover with {B}."

### Case 4.22: Prepare topics failed to load

Block `*/coaching_sessions/*/topics`. Open the dialog and go to A's "Review 2 topics" step.

**Pass:**
- Inside the step body, the card error pattern: an alert badge, an error line and a Try again pill.
- Remove the block and click Try again: A's topics load in the step.

## 5. Part D (PR 4): the Prepare pill

### Case 5.1: a future session's Prepare pill

Click **Prepare** on B's week grid card.

**Pass:**
- A one-step dialog opens, titled "Prepare".
- Under the title, a person header: B's avatar and name, with the session's date and time.
- One rail row, not grouped: "Add topics" with an empty circle. (On A's card it reads "Review 2 topics".) The row is a button.
- Position "1 of 1", with both arrows disabled.
- The body, Mark reviewed and the done state are as in section 4 (Part C). After Mark reviewed, the lead is empty, then "Close".
- Close the dialog: B's pill shows **✓ Ready** without a reload.

### Case 5.1b: a session with actions due

Click **Prepare** on A's week grid card.

**Pass:**
- The dialog opens on the topics step, "Review 2 topics", with the position "1 of 3".
- The flat rail lists the topics row, then A1 and A2, oldest due first: the same actions as A's row on the today card.
- Next goes to A1, an Action due step as in section 4, with "Action due before today's {time} session with A". Both arrows work.
- On G's day-X card, the dialog doesn't list G1, since G's today session claims it.

### Case 5.2: another week

Page the week grid to next week and click **Prepare** on J's card.

**Pass:** the same one-step dialog opens for J. Mark reviewed works, and J's pill turns Ready.

### Case 5.2b: a session two weeks out

Schedule a session for H two weeks from today, with no topics. H has no session today or this week.

**Pass:** H's **Prepare** pill opens the dialog with "Add topics", then H1. The position reads "1 of 2".

Cancel H's new session.

### Case 5.2c: a slow load

Throttle the network to Slow 3G and reload. Once the week grid shows, click **Prepare** on B's card.

**Pass:**
- The dialog opens at once, titled "Prepare", with quiet placeholder bars and no spinner.
- It fills in with B's step without flashing or reopening.
- Click **Prepare** again and press Escape before it fills in: the dialog closes.

Remove the throttle.

### Case 5.3: a started session

Reschedule B to have started 5 minutes ago, with no topics.

**Pass:** B's Prepare pill opens B's session page, not the dialog.

### Case 5.3b: a session with actions due

Click **Prepare** on A's week grid card (A in Review, reviews reset).

**Pass:**
- The rail lists "Review 2 topics", then A1, A3, A4, A5, A7 and A2: the same actions, in the same order, as under A in the Your tasks dialog (Case 4.1). The position reads "1 of 7".
- A4 has a check and an empty lead; the others are open with "Mark reviewed". A7 has the "Changed" pill and the rail dot.
- Mark reviewed works as in Case 4.10.
- On desktop, clicking a rail row goes to that step, as in the Your tasks dialog. The rail's checks and A7's dot are unchanged.

Reset reviews.

### Case 5.4: the Ready pill

**Pass:**
- C's **✓ Ready** pill opens the dialog for C on its topics step: "Prepare for C", its rail row checked and the topics editable. C1 follows it in the rail, the position reads "1 of 2", and the lead isn't "Close" while C1 is open. Add a topic and close: C stays Ready.
- Both pills look as before, including the arrow.

## 6. Part E: regression

1. **Next session card:** run `next_session_card_manual_testing.md` Cases 4.1, 5.2 and 5.4. Its "Actions due" row and counts are unchanged.
2. **Stepped dialogs:** the New session dialog and the add member, add relationship and change relationship dialogs change only by the rail circle from PR #604. Run `new_session_dialog_manual_testing.md` A1 and A8.
3. **Actions page:** lists, filters, overdue marking and status changes behave as before.
