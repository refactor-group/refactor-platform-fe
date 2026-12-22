# Test Plan: Manually Testing the Coaching Session Header

This plan checks the header on the coaching session page (`/coaching-sessions/[id]`): the title, the line under it (the person pill, where the session stands, the time, the info button), the profile summary, Join, the transcript button and the ⋯ menu, on a desktop and a phone.

Results go in the PR, not in this plan.

The header's labels, time text, menu rules and Join decisions are covered by unit tests, and the phone sheets by a mocked Playwright spec. The countdown's timing details (when each state begins, overtime for someone who stayed, the call ending) are covered by `session_countdown_manual_testing.md`; this plan only checks what the header shows for each state. This plan is the real-browser pass: a real backend, two participants, real time, a phone, Dark, the keyboard and a screen reader.

## 1. Prerequisites

1. **Backend:** `main` with the relationship activity read, on `:4000`, email off (`RESEND_API_KEY=` blank). Part 6 also needs the usual `RECALL_AI_*` settings or the Recall simulator (`RECALL_AI_BASE_URL=http://localhost:4900` and `npm run recall-sim`).
2. **Frontend:** the branch under test with `npm run dev`.
3. **Logins:** a coach (**C**, `PW_USER_LOGIN_*` in `.env.local`), C's coachee (**E**) in a second browser profile or private window, two colleagues (**K1**, **K2**) in a colleague relationship, and an org admin (`PW_ORG_ADMIN_LOGIN_*`) for case 10.3.
4. **Meeting link:** C has a Google Meet link set up (Settings › Integrations). One relationship without a link is needed for case 5.6.
5. **Seed sessions** between C and E with the New session dialog, relative to when you run each part:

   | Session | Start | Duration | For |
   | --- | --- | --- | --- |
   | **S1** | About 20 minutes from now | 10 minutes (type it) | Parts 2, 5, 6 |
   | **S2** | Tomorrow | 45 minutes | Parts 2, 3, 7 (no later session booked after it) |
   | **S3** | Yesterday (or any past day), with a note or an action | 30 minutes | Parts 2, 5, 7 (past: Remove, refused) |
   | **S4** | Any time, then cancel it from the week grid's card menu | 30 minutes | Part 8 |
   | **S5** | Next week, after S2 | 30 minutes | Case 7.3 (a later session is booked) |
   | **S6** | The day after tomorrow | 30 minutes | Case 7.2 (canceled there; throwaway) |
   | **S7** | A weekly series starting next week, 3 sessions | 30 minutes | Case 7.8 |
   | **S8** | Any past day, with no content | 30 minutes | Case 7.4 (Remove succeeds) |
   | **K-S1** | Tomorrow, between K1 and K2 | 30 minutes | Part 9 |

   Run Part 7's cancel steps last within the part, and never on S2.
6. **Removed member:** a relationship whose other participant has left the org (the fixture from `relationship_access_manual_testing.md`), for cases 7.9 and 10.4.
7. **Time zone:** profile America/Chicago for C. For Part 4 and case 12.3 set the machine (or emulated browser) zone to Europe/London.
8. **Theme:** run visual cases in Light and Dark.
9. **Widths:** desktop 1440×900; phone 360×740 (on Playwright MCP use an `isMobile` context; a plain 360px viewport is zoomed).

## 2. The line under the title

### Case 2.1: what the line holds
Open S2 as C.

**Pass:**
- The title is in the Section size, regular weight. Click it: it is still editable, and a saved title shows at once.
- Under it, in order: a pill with E's avatar and full name, then `Tomorrow at <time>`, then an (i). No state label, so no middle dot.
- C's own name is nowhere on the line. No coach / coachee slash, no dark dots.
- No time zone chip on the line.

### Case 2.2: each state
Open S1 as C and keep it open through the session. Compare with the table:

| When | State label | Time text |
|---|---|---|
| More than 15 minutes before | none | `Today at <start>` |
| Within 15 minutes | `Starts in N min`, accent | `Today at <start>` |
| Running | pulsing dot, `Live · N min in`, accent | `Until <end>` |
| After the end, still on the page | pulsing dot, `Live · N min over`, warning color | `Until <end>` |

**Pass:**
- Each row appears without a reload, within 15 seconds of the minute turning.
- `N min in` counts minutes since the start, rounded down, never 0: 30 seconds in reads `Live · 1 min in`.
- A middle dot sits between the state label and the time, and only then.
- The pulsing dot shows only while live. Under reduced motion it holds still.

### Case 2.3: a past session
Open S3 as C.

**Pass:** `Ended` in Ink 2, a middle dot, then the start only: `<Mon d> at <start>`, no end time. The year shows only when it isn't this year.

### Case 2.4: a session held earlier today
Open a session that started and ended earlier today.

**Pass:** `Ended`, then `Today at <start>`, no end time.

### Case 2.5: loading holds still
Throttle the network to Slow 4G and reload S2.

**Pass:** the title skeleton shows; the line holds its height while it loads; nothing below the header moves when it fills in. The transcript button, ⋯ and Join show disabled until the session and relationship load, with no "set up a Google Meet link" tooltip while loading.

### Case 2.6: what stays the same
**Pass:** the browser tab title is the session title (or the untitled fallback). The progress line under the header fills during the session as before. Nothing below the header has changed.

## 3. The info popover

### Case 3.1: an upcoming session
On S2 as C (machine zone = profile zone), click the (i).

**Pass:**
- A popover titled `Session time` reads `<Weekday>, <Mon d>, <start> to <end>, 45 minutes.`
- Under it, on its own line: `Times are shown in Chicago time.`
- No zone chip in it.
- Escape closes it and focus returns to the (i). An outside click closes it too.
- The (i) has the accessible name `About Session time`.

### Case 3.2: an ended session
Open S3 as C and click the (i).

**Pass:** it reads `This session was held on <Weekday>, <Mon d>, <start> to <end>. It was set for 30 minutes.` with the zone note on its own line below. (`and ended …` appears only for a session whose call end is known; see case 6.1.)

## 4. Away from your profile's zone

Set the browser zone to Europe/London, reload S2 as C.

### Case 4.1: the chip moves into the popover
**Pass:**
- The line has no chip. The times on the line are in the zone the chip says (by default, the browser zone).
- Open the (i): the zone note reads `Times are shown in London time.` and a `London time` chip sits under it.
- Click the chip: the shipped zone menu opens (`Show times in`, both zones with their clocks, `Change my time zone to London`).

### Case 4.2: switching changes every time in the header
Choose Chicago in the zone menu.

**Pass:** without a loading flash, the time text, the zone note (`Chicago time`) and the chip label all switch to Chicago. The state label is unchanged. Switch back: all return.

## 5. Join

### Case 5.1: the pill
Open S1 as C before it starts.

**Pass:** the page's only accent pill reads `Join on Google Meet` with a camera icon. The controls read, left to right: transcript, ⋯, Join. No dropdown chevron. No red recording dot anywhere.

### Case 5.2: a coach's first Join records
Click Join (S1, no transcript yet).

**Pass:**
- The meeting opens in a new tab, with no pop-up blocker prompt.
- One recording starts: the transcript button's indicator shows recording within a few seconds; the backend shows one meeting recording for S1.
- If S1 is running, the pill becomes the quiet `Rejoin` (fill, not accent).

### Case 5.3: a second click never starts a second recording
Click Join (or Rejoin) again, quickly, twice.

**Pass:** each click opens the meeting only. Still one recording on the backend. No error toast.

### Case 5.4: a transcript already exists
On a session with a completed transcript, as C, reload and click Join.

**Pass:** `Replace existing transcription?` opens with three ways out: keep the existing transcript (closes, nothing opens), `Join without recording` (opens the meeting only, no new recording), and replace (opens the meeting and starts a new recording). Each way out returns focus to Join.

### Case 5.5: a coachee only opens the meeting
Open S1 as E and click Join.

**Pass:** the meeting opens; no recording starts from E's click. While C's recording is live, E still sees `Join on Google Meet` until E clicks it. After E clicks, during the session, E sees `Rejoin`.

### Case 5.6: no meeting link
Open a session in the relationship without a link.

**Pass:** the pill shows disabled (accent disabled color). Hovering shows the shipped tooltip about setting up a Google Meet link.

### Case 5.7: an ended session
Open S3 as C, then as E.

**Pass:** Join stays in its place, disabled, reading `Join on Google Meet`. Hovering it shows the tooltip `This session has ended`. Clicking does nothing. During S1's overtime, with C's recording still live, open S1 fresh in a new tab as E (arriving after the scheduled end): Join is enabled. Once the recording ends, it turns disabled with the same tooltip. (`Join on Zoom` and plain `Join` are covered by unit tests; there is no Zoom fixture.)

### Case 5.8: a canceled session
Open S4 as C.

**Pass:** no Join at all.

### Case 5.9: a failed start is a toast
Stop the backend's Recall settings (or have the simulator refuse), then click Join as C on a fresh session.

**Pass:** the meeting still opens; a toast reads `Couldn't start transcription`. Nothing inline. Restore Recall and click again: the click starts a recording (the failed start didn't lock it out), and the meeting opens.

## 6. A real call ending

Run with a real Meet call (or the Recall simulator) on S1.

### Case 6.1: Ended and Rejoin
Join as C, let the recording start, then end the call before S1's end time.

**Pass:**
- The state label reads `Ended` in Ink 2; the time text reads `Today at <start>`.
- Open the (i): it reads `This session was held on <Weekday>, <Mon d>, <start> to <end>. It was set for <n> minutes and ended <on time | m minutes early | m minutes over>.`, with `Times are shown in Chicago time.` on its own line below.
- Join stays enabled, as `Rejoin` for C (who joined this visit). Reload: the pill is `Join on Google Meet` again (Rejoin doesn't survive a reload).
- 30 minutes after the call ended, if S1's scheduled end hasn't passed, the label still reads `Ended` and Join (or Rejoin) stays enabled. Once both 30 minutes after the call and the scheduled end have passed, the label stays `Ended`, the time reads `Today at <start>`, and Join turns disabled, reading `Join on Google Meet`, with the tooltip `This session has ended`.

### Case 6.2: joining while Processing
Right after the call ends, while the recording shows Processing, click Join as C.

**Pass:** the meeting opens. No new recording starts and no Replace dialog appears.

## 7. The ⋯ menu

### Case 7.1: the coach's menu
Open S2 as C (no later session booked: delete S5 first, or run this before seeding it). Click ⋯.

**Pass:**
- The trigger has the accessible name `More for this session`, turns accent tint while open.
- Items, in order: `Copy session link`, `Reschedule…`, `Schedule next session…`, a divider, `Cancel session…` (destructive color).
- No series items, no Resend invite, no Open session, no Request a new time.

### Case 7.2: each item
**Pass:**
- Copy session link: a toast `Session link copied`; the clipboard holds the session's URL.
- Reschedule…: the scheduling dialog opens in move mode on S2, naming E.
- Schedule next session…: the scheduling dialog opens with E chosen.
- Cancel session…: open S6, choose it, see the shipped confirmation, and confirm. The page stays where it is and shows its canceled state in place: the banner, the `Cancelled` label, no Join, a read-only title. It does not switch to the full canceled page. Focus returns to ⋯, not the body.
- Reschedule… on S2, moved an hour later: once saved, the header's time text shows the new time without a reload.
- Schedule next session… on S2, saved for next week: reopen ⋯ without a reload; `Schedule next session…` is gone.

### Case 7.3: a later session is booked
Seed S5, reload S2, open ⋯.

**Pass:** no `Schedule next session…`.

### Case 7.4: a past session
Open S3 as C.

**Pass:** no `Reschedule…`; the destructive item reads `Remove session…`. Confirm it on S3 (has content): a toast says it couldn't be removed because it has notes, actions or agreements; the page is unchanged. Confirm it on S8 (no content): the page shows the canceled state in place.

### Case 7.5: Stop recording
During S1 with C's recording live, open ⋯ as C.

**Pass:** `Stop recording…` sits after a divider, before a second divider and Cancel. It opens `Stop recording?`; confirming makes the bot leave, and focus returns to ⋯ (also when kept). While Processing the item is gone. Then click Rejoin: the meeting opens and a new recording starts, after the `Replace existing transcription?` check if a transcript exists.

### Case 7.6: the coachee's menu
Open S1 and S2 as E.

**Pass:** only `Copy session link`, including while C's recording is live. Never Reschedule, Schedule next, Stop recording, Cancel or Request a new time.

### Case 7.7: a failed action is a toast
Stop the backend, then choose Cancel session… › confirm.

**Pass:** a toast says the session couldn't be canceled; nothing inline; the page stays as it was.

### Case 7.8: a series session
Open the first session of S7 as C.

**Pass:** no View series, Edit series or Cancel series. `Reschedule…` opens the move dialog for this session (with the shipped this-or-following choice).

### Case 7.9: scheduling blocked
Open a session in the removed-member relationship as its remaining scheduler.

**Pass:** no `Reschedule…` and no `Schedule next session…`; `Cancel session…` (or `Remove session…`) stays.

### Case 7.10: the other person cancels while the page is open
Open S2 as E. As C, in the other window, cancel S2 from the week grid's card menu.

**Pass:** E's header turns to the canceled state without a reload: banner, `Cancelled`, no Join, ⋯ with Copy only.

## 8. Canceled

Open S4 as C.

**Pass:** the shipped banner; state label `Cancelled` then `<Mon d> at <time>`; title read-only; no Join; ⋯ holds only `Copy session link`.

## 9. Colleagues

Open K-S1 as K1, then as K2.

**Pass:** each sees the other colleague's pill. Both see the scheduler's menu (Copy, Reschedule, Schedule next when nothing later is booked, Cancel). Both get the recording Join.

## 10. The person pill and profile summary

### Case 10.1: presence
Open S2 as C. In E's window, open S2 too.

**Pass:** within a few seconds a small green dot appears on E's avatar, ringed in the page background (check Dark: no white ring). Close E's tab: the dot goes. The pill's accessible name includes `here now` only while E is there.

### Case 10.2: the summary
Click E's pill.

**Pass:**
- The pill turns accent tint, `aria-expanded="true"`.
- A dialog labeled with E's name: a 40px avatar, the name, E's email on one line (truncated if long), a hairline, `Last seen` and `Local time` rows.
- While E is on the page: `Here now`. After E leaves: `Just now` for about five minutes, then `N minutes ago`. A person never active reads `Not yet`.
- `Local time` reads `<E's clock now> · <E's city>`, e.g. `2:18 PM · Chicago`. Hidden when E has no profile zone.
- No buttons or links inside. Escape, an outside click, or the pill closes it; focus returns to the pill.

### Case 10.3: Members agrees
As the org admin, open Members.

**Pass:** E's last active there and `Last seen` here describe the same instant (the wording differs: Members says "active now", the header "Here now" or "Just now").

### Case 10.4: a removed member
Open a session in the removed-member relationship and click the pill.

**Pass:** the summary shows the name and email; no `Last seen` row.

### Case 10.5: the activity read fails
Stop the backend after the page loads, then click E's pill.

**Pass:** the summary shows the name, email and `Local time`; no `Last seen` row, no error.

## 11. Keyboard and screen reader

**Pass:**
- Tab reaches, in order: the title, the pill, the (i), the transcript button, ⋯, Join.
- Enter or Space opens each popover and the menu. Arrow keys move through menu items. Escape closes and returns focus to the opener.
- The state label (`Live · N min in`) is a timer that doesn't announce each tick (`role="timer"`, `aria-live="off"`).
- Focus returns to its opener after each dialog: Replace existing transcription (Join), Stop recording and Cancel session (⋯).
- The pill, (i) and ⋯ announce that they open a popup and whether it is expanded.
- A disabled menu item (Reschedule… or Cancel session… while the session list read is slow) is announced as dimmed (`aria-disabled`).

## 12. Phones (360×740)

### Case 12.1: layout
Open S1 as C during the session.

**Pass:** the title on its own row; then the pill and the state label; then the time and the (i); then the controls on their own row, right-aligned: transcript, ⋯, Join (44px tall). No horizontal scroll at 360px. Retitle S1 to a long title (about 120 characters) and use a person with a long name: both wrap or truncate, still no horizontal scroll, and editing the title shows two full lines.

### Case 12.2: the ⋯ sheet
Tap ⋯ on S2 as C.

**Pass:**
- A bottom sheet rises with the same items, order and dividers as the desktop menu, as 48px rows with the same icons; Cancel session… in the destructive color. The ⋯ stays accent tint while it is open.
- Tap Copy session link: the sheet closes first, then the `Session link copied` toast shows.
- Tap Cancel session… (on S6): the sheet closes and the confirmation opens; Keep session returns focus to ⋯.
- On a slow network, a row that waits for the session list (Reschedule…, Cancel session…) shows dimmed, can still be focused, and does nothing when tapped.

### Case 12.3: the profile and info sheets
**Pass:**
- The pill opens the profile summary as a bottom sheet titled with E's name, holding the same rows; the pill stays accent tint while it is open.
- The (i) opens a bottom sheet titled `Session time`, with the info text and the zone note on its own line.
- With the browser in London: the sheet also holds the chip, which opens the shipped phone zone sheet over it. Closing the zone sheet (choosing a zone, tapping outside, or Escape) leaves the info sheet open with focus on the chip. Closing the info sheet returns focus to the (i).
- Each sheet closes by a tap outside, its close button, or Escape, and focus returns to its opener.
- No horizontal scroll at 360px with any sheet open.

## 13. Dark

Repeat 2.1, 5.1, 5.7, 7.1, 10.2, 12.2 and 12.3 in Dark.

**Pass:** every surface uses the dark tokens: no white rings, no light-only fills, the accent pill readable, the disabled Join and its tooltip readable, the destructive item readable, the sheets and their handle on the dark surface.
