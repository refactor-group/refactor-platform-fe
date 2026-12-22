# Test Plan: Manually Testing the Session Countdown

This plan checks the countdown on the coaching session page: the state label and time in the line under the title, and the header divider that fills as the session runs.

Results go in the PR, not in this plan.

The countdown logic and the running-to-overtime switch are also covered by unit tests and a mocked Playwright spec. This plan is the real-browser pass on top of them: real time, a real backend, two participants, a phone, Dark, and a screen reader. Part 6 ends real calls; Part 7 runs every reason the recording bot can leave for through the Recall simulator (`npm run recall-sim`).

## 1. Prerequisites

1. **Backend:** run `main` on `:4000` with email off (`RESEND_API_KEY=` blank). Parts 6 and 7 need a backend that records why the recording bot left (`end_reason`), which isn't on `main` yet: run its branch instead.
   - Part 6 uses real Recall: the backend's usual `RECALL_AI_*` settings, and a Google Meet link on the session.
   - Part 7 uses the Recall simulator instead: start the backend with `RECALL_AI_BASE_URL=http://localhost:4900`, then run `RECALL_AI_WEBHOOK_SECRET=<the backend's secret> npm run recall-sim` in the frontend checkout. No bot reaches Recall.
2. **Frontend:** check out the branch under test and run `npm run dev` on `:3000`.
3. **Logins** (`PW_*_LOGIN_*` in `.env.local`): a coach, and that coach's coachee in a second browser profile or private window.
4. **Seed sessions** with the New session dialog, relative to when you run each part:

   | Session | Start | Duration | For |
   | --- | --- | --- | --- |
   | **S1** | About 25 minutes from now | 10 minutes (type it) | Parts 2 to 6, 8 |
   | **S2** | Any time later today | 30 minutes | Part 5 (switching sessions) |
   | **S3** | Any time, then cancel it from the week grid's card menu | 30 minutes | Part 9 |
   | **S4** | Now | 60 minutes | Part 7 (simulated end reasons) |

   S1 runs through every state in about 45 minutes. Reseed it to repeat a part.
5. **Time zone:** set the profile time zone to one that differs from the machine's, for example profile America/Chicago and OS Europe/London.
6. **Theme:** run the visual cases in both Light and Dark (avatar menu › Appearance).
7. **Widths:** desktop at 1440×900 and a phone at 360×740.

The countdown updates every 15 seconds, so allow up to 15 seconds after a minute turns before judging a number.

## 2. Before the start

### Case 2.1: more than 15 minutes before

Open S1's page as the coach about 20 minutes before it starts.

**Pass:**
- The line reads `<coachee pill> Today at <time> (i)`, with no state label and no `·`: for example `Today at 2:30 PM`. No zone abbreviation, and no zone chip on the line. A session tomorrow reads `Tomorrow at 2:30 PM`, a later one `Aug 20 at 2:30 PM`; the year follows the date only when it isn't this year.
- The (i) opens **Session time**: the weekday, date, start to end and length, then "Times are shown in <city> time." on its own line. The zone chip sits under that only while you are away from your profile zone (Part 10).
- The divider under the header is plain gray.

### Case 2.2: within 15 minutes

Keep the page open until S1 is 15 minutes or less away.

**Pass:**
- Without a reload, `Starts in N min` appears after the pill, in the accent color, then `·` and `Today at <time>`.
- N counts down by one each minute, rounded up: at 4 minutes 30 seconds before, it reads "Starts in 5 min".
- No live dot. The divider stays plain gray.

## 3. While it runs

### Case 3.1: the start

Keep the page open as S1 starts.

**Pass:**
- Within 15 seconds of the start time, the label becomes a pulsing dot and `Live · 1 min in`, and the time reads `Until <end time>`.
- The divider starts filling in the accent color from the left.

### Case 3.2: counting down

**Pass:**
- In the first half, the minutes since the start rise by one each minute, rounded down, up to `Live · 4 min in`.
- Halfway, the label switches to the minutes left, `Live · 5 min left`, without a reload. They then fall by one each minute, rounded up.
- The divider's fill tracks the share of the session gone: about halfway at `Live · 5 min left`.
- In the last minute, the label reads `Live · 1 min left`.
- Numbers don't shift the line sideways as they change (tabular figures).

## 4. Overtime

### Case 4.1: staying past the end

Keep S1's page open, without reloading, as the session's scheduled end passes.

**Pass:**
- Within 15 seconds of the end, the label becomes `Live · 1 min over` in the warning color (the overdue orange). The pulsing dot stays.
- The divider fills the full width in the warning color.
- The time still reads `Until <end time>`.
- The minutes count up: `Live · 2 min over`, `Live · 3 min over`.

### Case 4.2: other tabs don't count as leaving

While in overtime, switch to another browser tab for two minutes, then come back.

**Pass:** the page still shows overtime, with the minutes caught up.

### Case 4.3: no cap

Leave the page open 35 minutes past the end.

**Pass:** it still shows `Live · 35 min over`.

## 5. Leaving and coming back

Start each case from S1's page in overtime (Case 4.1).

### Case 5.1: reload

**Pass:** after the reload, the label reads `Ended` in the quiet gray, with no dot, then `·` and the start (`Today at <start>`), and the divider is plain gray. The (i) reads "This session was held on <weekday>, <date>, <start> to <end>. It was set for 10 minutes.", with nothing about how it ended.

### Case 5.2: going elsewhere in the app

Go to the dashboard, then back to S1's page.

**Pass:** `Ended`, `Today at <start>`, plain gray divider. **Join on Google Meet** stays in place but disabled, never **Rejoin**; hover or focus shows "This session has ended", and clicking opens nothing.

### Case 5.3: switching sessions

Open S2 from the Join session menu, then come back to S1 the same way.

**Pass:**
- S2 shows its own state (Case 2.1 or 2.2), never S1's overtime.
- Back on S1: `Ended`, `Today at <start>`.

### Case 5.4: arriving after the end

Close S1's page. Open it fresh after its end.

**Pass:** `Ended`, `Today at <start>`, plain gray divider.

## 6. When the call ends (real call)

As the coach, click **Join** on S1, which starts transcription, so Recall's bot is in the call. The bot waits 3 minutes after everyone else leaves before it leaves itself; only then, or when the host ends the call for everyone, does the page treat the call as ended.

To see why the bot left, open DevTools › Network and read `end_reason` in the latest `meeting_recording` response.

### Case 6.1: everyone leaves in overtime (`everyone_left`)

From Case 4.1, with the page open, have both participants leave the call.

**Pass:**
- Once the bot leaves (3 minutes after the last person), the label reads `Ended` in the quiet gray, with no dot, and the time reads `Today at <start>`. The (i) reads "This session was held on <weekday>, <date>, <start> to <end>. It was set for 10 minutes and ended N minutes over.", where N counts to the minute the last person left, not the bot's wait.
- The divider keeps its full warning fill.
- 30 minutes after the call ended, the label and the time stay as they were, and the divider turns plain gray.
- `end_reason` is `everyone_left`.

### Case 6.2: everyone leaves early (`everyone_left`)

Seed a 60-minute session that starts now. With the page open, click **Join** (it starts transcription), then have both participants leave the call about 10 minutes in.

**Pass:**
- The label reads `Ended`, in the quiet gray, with no dot, and the time reads `Today at <start>`. The (i) reads "This session was held on … It was set for 60 minutes and ended N minutes early."
- The divider keeps the fill it had when the call ended.
- 30 minutes after the call ended, and after the scheduled end, the label and the time stay as they were.
- After the scheduled end, Join is disabled with the tooltip "This session has ended".

### Case 6.3: the host ends the call for everyone (`host_ended`)

Reseed S1 and wait until it runs. Click **Join**, then the host chooses End call for everyone.

**Pass:** within seconds, `Ended` with no dot, and the (i) says how many minutes early it ended. `end_reason` is `host_ended`.

### Case 6.4: stopping the recording isn't ending the call (`stopped`)

Reseed S1 and wait until it runs. Click **Join**, then choose ⋯ › **Stop recording…** while the call goes on.

**Pass:** the countdown keeps running as in Part 3 or 4. The recording is `cancelled` with `end_reason` `stopped`.

### Case 6.5: removing the bot isn't ending the call (`removed_by_host`)

Reseed S1 and wait until it runs. Click **Join**, then remove the bot from the meeting as the host while the call goes on.

**Pass:** the countdown keeps running as in Part 3 or 4, with the pulsing dot. `end_reason` is `removed_by_host`.

### Case 6.6: a short drop doesn't end the call

Reseed S1 and wait until it runs. Click **Join**. Both participants leave the call and rejoin within a minute.

**Pass:** the bot stays in the call, the countdown keeps running, and `end_reason` stays null.

### Case 6.7: a call before the start doesn't count

Reseed S1. About 10 minutes before it starts, click **Join**, then have everyone leave. Wait for S1 to start.

**Pass:** at the start, the countdown runs as in Part 3, with the pulsing dot, and never reads `Ended`.

### Case 6.8: no one joins (`no_one_joined`, about 20 minutes)

Seed a 60-minute session that starts now. Click **Join** to start transcription, but have no one join the call. Wait for the bot to give up (Recall's no-one-joined wait, 20 minutes by default).

**Pass:** the countdown keeps running, with the pulsing dot. `end_reason` is `no_one_joined`.

### Case 6.9: a long drop (known limit)

Reseed S1 and wait until it runs. Click **Join**. Both participants leave for longer than the bot's wait (3 minutes), then rejoin from the call's own link, not the page.

**Pass:** the label freezes at `Ended` when the bot leaves and stays frozen after the rejoin. Nothing can see a call resume without a bot. Clicking **Rejoin** on the page starts a new recording, and the countdown runs again.

## 7. Every end reason (simulated)

Use the Recall simulator setup from Prerequisite 1 and S4. For each row: with S4's page open as the coach, click **Join** (the bot is created at the simulator), then in the simulator type `join <S4's page URL>`, then the row's command. To run the next row, click **Join** or **Rejoin** again; if it won't start a new recording, seed another session like S4.

| Case | Simulator command | Pass |
| --- | --- | --- |
| 7.1 | `end <url> everyone_left` | `Ended`, no dot; the (i) says how many minutes early it ended, counted to `ended_at`, still after 30 minutes and after the scheduled end |
| 7.2 | `end <url> host_ended` | `Ended`, no dot |
| 7.3 | `end <url> removed_by_host` | Countdown keeps running, with the dot |
| 7.4 | `end <url> no_one_joined` | Countdown keeps running, with the dot |
| 7.5 | `end <url> inactivity` | Countdown keeps running, with the dot |
| 7.6 | `end <url> time_limit` | Countdown keeps running, with the dot |
| 7.7 | none: ⋯ › **Stop recording…** | Countdown keeps running; recording `cancelled`, `end_reason` `stopped` |
| 7.8 | `end <url> other` | Countdown keeps running, with the dot |

**Pass for every row:**
- `end_reason` in the `meeting_recording` response matches the row (for 7.8, `other`), and the page updated without a reload.
- No error toast, and Join, ⋯ and the transcript indicator still work.

### Case 7.9: overtime with each freezing reason

Seed a 10-minute session that starts now and keep its page open past the end, as in Case 4.1. Four or more minutes past the end, run 7.1's steps; the backend dates `everyone_left` back by the bot's 3-minute wait, so an earlier run has no "over" in the (i). Then repeat with a fresh session for 7.2, which isn't dated back.

**Pass:** `Ended` with no dot, the (i) reads "… It was set for 10 minutes and ended N minutes over.", and the divider is full and warning-colored. For `everyone_left`, the time is when the last person left: the bot's wait isn't counted.

## 8. Two participants

Reseed S1. The coach opens it before the start; the coachee doesn't open it yet.

### Case 8.1: running

The coachee opens S1 while it runs.

**Pass:** both see the same `Live · N min in` or `Live · N min left` (allowing 15 seconds) and the same divider fill. Each sees the other's pill with the green presence dot.

### Case 8.2: overtime is per viewer

Both stay on the page past the end. Then the coachee reloads.

**Pass:**
- Both see overtime until the reload.
- After the reload, the coachee sees `Ended` and `Today at <start>`; the coach still sees overtime.

## 9. Canceled session

Open S3's page.

**Pass:** the label reads `Cancelled` in the quiet gray, then the day and time (`Today at <time>`, `Tomorrow at <time>` or the date), with no dot and a plain gray divider, whatever the time.

## 10. Time zone

With the profile zone differing from the machine's (Prerequisite 5), run Case 3.1 again.

**Pass:**
- The times show the profile zone. The (i)'s **Session time** names it, and under its text the zone chip names it too; the chip switches the times to the machine's zone and back.
- The countdown starts at the session's real start, not shifted by the zone difference.

## 11. Phone and Dark

### Case 11.1: phone

At 360×740, run Cases 2.2, 3.2 and 4.1.

**Pass:**
- The line takes two rows: the pill and the label, then the time and the (i). No `·`.
- Nothing is cut off, and the divider fills as on desktop.
- No horizontal scroll.

### Case 11.2: Dark

Run Cases 3.2 and 4.1 in Dark.

**Pass:** the countdown text, the live dot, the accent fill and the warning color all read clearly against the dark background.

## 12. Screen reader

With VoiceOver (macOS) on, move to the countdown while S1 runs.

**Pass:**
- It reads the label, for example "Live · 3 min left". The dot isn't read.
- The pill reads the other person's name, then "here now" while they have the page open.
- Minute changes aren't announced on their own while focus is elsewhere.
