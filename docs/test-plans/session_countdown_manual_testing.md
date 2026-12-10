# Test Plan: Manually Testing the Session Countdown

This plan checks the countdown on the coaching session page: the segment after the date in the line under the title, and the header divider that fills as the session runs.

Results go in the PR, not in this plan.

The countdown logic and the running-to-overtime switch are also covered by unit tests and a mocked Playwright spec. This plan is the real-browser pass on top of them: real time, a real backend, two participants, a phone, Dark, and a screen reader.

## 1. Prerequisites

1. **Backend:** run `main` on `:4000` with email off: `RESEND_API_KEY=` and `SESSION_REMINDER_EMAIL_TEMPLATE_ID=` both blank. No backend branch is needed.
2. **Frontend:** check out the branch under test and run `npm run dev` on `:3000`.
3. **Logins** (`PW_*_LOGIN_*` in `.env.local`): a coach, and that coach's coachee in a second browser profile or private window.
4. **Seed sessions** with the New session dialog, relative to when you run each part:

   | Session | Start | Duration | For |
   | --- | --- | --- | --- |
   | **S1** | About 25 minutes from now | 10 minutes (type it) | Parts 2 to 6 |
   | **S2** | Any time later today | 30 minutes | Part 5 (switching sessions) |
   | **S3** | Any time, then cancel it from the week grid's card menu | 30 minutes | Part 7 |

   S1 runs through every state in about 45 minutes. Reseed it to repeat a part.
5. **Time zone:** set the profile time zone to one that differs from the machine's, for example profile America/Chicago and OS Europe/London.
6. **Theme:** run the visual cases in both Light and Dark (avatar menu › Appearance).
7. **Widths:** desktop at 1440×900 and a phone at 360×740.

The countdown updates every 15 seconds, so allow up to 15 seconds after a minute turns before judging a number.

## 2. Before the start

### Case 2.1: more than 15 minutes before

Open S1's page as the coach about 20 minutes before it starts.

**Pass:**
- The line reads `Coach / Coachee · Today, <date> at <time> <zone chip>`, with no countdown segment: for example `Today, Aug 18 at 2:30 PM` followed by the **Chicago time** chip. No zone abbreviation. A session on another day reads `Scheduled for Aug 20 at 2:30 PM`; the year follows the date only when it isn't this year.
- The divider under the header is plain gray.

### Case 2.2: within 15 minutes

Keep the page open until S1 is 15 minutes or less away.

**Pass:**
- Without a reload, `· Starts in N min` appears after the zone chip. "Today," stays.
- N counts down by one each minute, rounded up: at 4 minutes 30 seconds before, it reads "Starts in 5 min".
- No live dot. The divider stays plain gray.

## 3. While it runs

### Case 3.1: the start

Keep the page open as S1 starts.

**Pass:**
- Within 15 seconds of the start time, the segment becomes a pulsing dot and `10 min left`.
- "Today," stays while the session started today; a session that started on an earlier day shows the date alone.
- The divider starts filling in the accent color from the left.

### Case 3.2: counting down

**Pass:**
- The minutes drop by one each minute, rounded up.
- The divider's fill tracks the share of the session gone: about halfway at `5 min left`.
- In the last minute, the segment reads `Under 1 min left`.
- Numbers don't shift the line sideways as they change (tabular figures).

## 4. Overtime

### Case 4.1: staying past the end

Keep S1's page open, without reloading, as the session's scheduled end passes.

**Pass:**
- Within 15 seconds of the end, the segment becomes `1 min over` in the warning color (the overdue orange). The pulsing dot stays.
- The divider fills the full width in the warning color.
- The date reads as in Case 3.1; it doesn't say "Held".
- The minutes count up: `2 min over`, `3 min over`.

### Case 4.2: other tabs don't count as leaving

While in overtime, switch to another browser tab for two minutes, then come back.

**Pass:** the page still shows overtime, with the minutes caught up.

### Case 4.3: no cap

Leave the page open 35 minutes past the end.

**Pass:** it still shows `35 min over`.

## 5. Leaving and coming back

Start each case from S1's page in overtime (Case 4.1).

### Case 5.1: reload

**Pass:** after the reload, the line reads `Held <date> at <time>` with no segment, and the divider is plain gray.

### Case 5.2: going elsewhere in the app

Go to the dashboard, then back to S1's page.

**Pass:** `Held <date> at <time>`, no segment, plain gray divider.

### Case 5.3: switching sessions

Open S2 from the Join session menu, then come back to S1 the same way.

**Pass:**
- S2 shows its own state (Case 2.1 or 2.2), never S1's overtime.
- Back on S1: `Held`, no segment.

### Case 5.4: arriving after the end

Close S1's page. Open it fresh after its end.

**Pass:** `Held`, no segment, plain gray divider.

## 6. Two participants

Reseed S1. The coach opens it before the start; the coachee doesn't open it yet.

### Case 6.1: running

The coachee opens S1 while it runs.

**Pass:** both see the same minutes left (allowing 15 seconds) and the same divider fill.

### Case 6.2: overtime is per viewer

Both stay on the page past the end. Then the coachee reloads.

**Pass:**
- Both see overtime until the reload.
- After the reload, the coachee sees `Held`; the coach still sees overtime.

## 7. Canceled session

Open S3's page.

**Pass:** the date and time alone, with no "Today", "Scheduled for" or "Held"; no countdown segment and a plain gray divider, whatever the time.

## 8. Time zone

With the profile zone differing from the machine's (Prerequisite 5), run Case 3.1 again.

**Pass:**
- The date and time show the profile zone, and the chip after them names it.
- The countdown starts at the session's real start, not shifted by the zone difference.

## 9. Phone and Dark

### Case 9.1: phone

At 360×740, run Cases 2.2, 3.2 and 4.1.

**Pass:**
- The countdown sits on its own line under the date, the zone chip stays on the date's line, with no `·` before it and none left at the end of the date's line.
- The date isn't cut off, and the divider fills as on desktop.
- No horizontal scroll.

### Case 9.2: Dark

Run Cases 3.2 and 4.1 in Dark.

**Pass:** the countdown text, the live dot, the accent fill and the warning color all read clearly against the dark background.

## 10. Screen reader

With VoiceOver (macOS) on, move to the countdown while S1 runs.

**Pass:**
- It reads the countdown text, for example "7 min left". The dot isn't read.
- Minute changes aren't announced on their own while focus is elsewhere.
