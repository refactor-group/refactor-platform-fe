# Test Plan: Manually Testing the Session Countdown

This plan checks the countdown on the coaching session page: the segment after the date in the line under the title, and the header divider that fills as the session runs.

Results go in the PR, not in this plan.

The countdown logic and the running-to-overtime switch are also covered by unit tests and a mocked Playwright spec. This plan is the real-browser pass on top of them: real time, a real backend, two participants, a phone, Dark, and a screen reader.

## 1. Prerequisites

1. **Backend:** run `main` on `:4000` with email off (`RESEND_API_KEY=` blank). Part 6 also needs a backend that records why the recording bot left (`end_reason`), which isn't on `main` yet: run its branch instead.
2. **Frontend:** check out the branch under test and run `npm run dev` on `:3000`.
3. **Logins** (`PW_*_LOGIN_*` in `.env.local`): a coach, and that coach's coachee in a second browser profile or private window.
4. **Seed sessions** with the New session dialog, relative to when you run each part:

   | Session | Start | Duration | For |
   | --- | --- | --- | --- |
   | **S1** | About 25 minutes from now | 10 minutes (type it) | Parts 2 to 7 |
   | **S2** | Any time later today | 30 minutes | Part 5 (switching sessions) |
   | **S3** | Any time, then cancel it from the week grid's card menu | 30 minutes | Part 8 |

   S1 runs through every state in about 45 minutes. Reseed it to repeat a part.
5. **Time zone:** set the profile time zone to one that differs from the machine's, for example profile America/Chicago and OS Europe/London.
6. **Theme:** run the visual cases in both Light and Dark (avatar menu › Appearance).
7. **Widths:** desktop at 1440×900 and a phone at 360×740.

The countdown updates every 15 seconds, so allow up to 15 seconds after a minute turns before judging a number.

## 2. Before the start

### Case 2.1: more than 15 minutes before

Open S1's page as the coach about 20 minutes before it starts.

**Pass:**
- The line reads `Coach / Coachee · Scheduled for <date and time>`, with no countdown segment.
- The divider under the header is plain gray.

### Case 2.2: within 15 minutes

Keep the page open until S1 is 15 minutes or less away.

**Pass:**
- Without a reload, `· Starts in N min` appears after the date. "Scheduled for" stays.
- N counts down by one each minute, rounded up: at 4 minutes 30 seconds before, it reads "Starts in 5 min".
- No live dot. The divider stays plain gray.

## 3. While it runs

### Case 3.1: the start

Keep the page open as S1 starts.

**Pass:**
- Within 15 seconds of the start time, the segment becomes a pulsing dot and `10 min left`.
- "Scheduled for" disappears; the date stays, without a prefix.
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
- The date still has no prefix; it doesn't say "Held on".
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

**Pass:** after the reload, the line reads `Held on <date and time>` with no segment, and the divider is plain gray.

### Case 5.2: going elsewhere in the app

Go to the dashboard, then back to S1's page.

**Pass:** `Held on <date and time>`, no segment, plain gray divider.

### Case 5.3: switching sessions

Open S2 from the Join session menu, then come back to S1 the same way.

**Pass:**
- S2 shows its own state (Case 2.1 or 2.2), never S1's overtime.
- Back on S1: `Held on`, no segment.

### Case 5.4: arriving after the end

Close S1's page. Open it fresh after its end.

**Pass:** `Held on`, no segment, plain gray divider.

## 6. When the call ends

These need S1 joined with transcription on, so the recording bot is in the call, and a backend that records why the bot left. The bot waits a few minutes after everyone else has left before it leaves; only then, or when the host ends the meeting for everyone, does the page treat the call as ended.

### Case 6.1: everyone leaves in overtime

From Case 4.1, with the page open, have both participants leave the call.

**Pass:**
- Once the bot leaves (a few minutes after the last person), the segment reads `Ended N min over`, frozen at the minute the last person left, not counting the bot's wait. The pulsing dot goes away; the warning color stays.
- The divider keeps its full warning fill.
- The number stops counting. The date still has no prefix.
- 30 minutes after the call ended, the line reads `Held on <date and time>`, with no segment and a plain gray divider.

### Case 6.2: everyone leaves early

Seed a 60-minute session that starts now. With the page open, join with transcription, then have both participants leave the call about 10 minutes in.

**Pass:**
- The segment reads `Ended N min early`, in the regular text color, with no dot.
- The divider keeps the fill it had when the call ended.
- 30 minutes after the call ended, `Held on`, though the session's slot still has about 20 minutes left.

### Case 6.3: stopping the recording isn't ending the call

Reseed S1 and wait until it runs. Join with transcription, then stop the recording from the Join menu while the call goes on.

**Pass:** the countdown keeps running as in Part 3 or 4.

### Case 6.4: removing the bot isn't ending the call

Reseed S1 and wait until it runs. Join with transcription, then remove the bot from the meeting as the host while the call goes on.

**Pass:** the countdown keeps running as in Part 3 or 4, with the pulsing dot.

### Case 6.5: a short drop doesn't end the call

Reseed S1 and wait until it runs. Join with transcription. Both participants leave the call and rejoin within a minute.

**Pass:** the bot stays in the call and the countdown keeps running.

### Case 6.6: a call before the start doesn't count

Reseed S1. About 10 minutes before it starts, join with transcription, then have everyone leave. Wait for S1 to start.

**Pass:** at the start, the countdown runs as in Part 3, with the pulsing dot, and never reads `Ended`.

## 7. Two participants

Reseed S1. The coach opens it before the start; the coachee doesn't open it yet.

### Case 7.1: running

The coachee opens S1 while it runs.

**Pass:** both see the same minutes left (allowing 15 seconds) and the same divider fill.

### Case 7.2: overtime is per viewer

Both stay on the page past the end. Then the coachee reloads.

**Pass:**
- Both see overtime until the reload.
- After the reload, the coachee sees `Held on`; the coach still sees overtime.

## 8. Canceled session

Open S3's page.

**Pass:** no countdown segment and a plain gray divider, whatever the time.

## 9. Time zone

With the profile zone differing from the machine's (Prerequisite 5), run Case 3.1 again.

**Pass:**
- The date shows the profile zone, as before.
- The countdown starts at the session's real start, not shifted by the zone difference.

## 10. Phone and Dark

### Case 10.1: phone

At 360×740, run Cases 2.2, 3.2 and 4.1.

**Pass:**
- The countdown sits on its own line under the date, with no `·` before it and none left at the end of the date's line.
- The date isn't cut off, and the divider fills as on desktop.
- No horizontal scroll.

### Case 10.2: Dark

Run Cases 3.2 and 4.1 in Dark.

**Pass:** the countdown text, the live dot, the accent fill and the warning color all read clearly against the dark background.

## 11. Screen reader

With VoiceOver (macOS) on, move to the countdown while S1 runs.

**Pass:**
- It reads the countdown text, for example "7 min left". The dot isn't read.
- Minute changes aren't announced on their own while focus is elsewhere.
