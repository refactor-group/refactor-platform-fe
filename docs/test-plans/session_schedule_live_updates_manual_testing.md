# Test Plan: Live Updates When Sessions Are Scheduled, Moved or Cancelled

Checks that the `coaching_sessions_changed` event reaches the other participant's open pages, so their week grid, dashboard and session page update without a reload. It also checks that a dropped stream catches up after it reconnects.

Record results wherever the run is reported (PR, commit body, coordination board), never in this file.

---

## 1. Prerequisites

- Frontend on `http://localhost:3000`, backend on `http://localhost:4000`.
- **Backend:** built from a branch that has `coaching_sessions_changed` (rs#555 or later) and the cancellation 410 (rs#558 or later). Before starting, run a quick schedule write and confirm the event shows up in the raw stream (section 2). If it doesn't, the binary predates the branch.
- **Email:** off. Run against a scratch copy of the dev database, with a fake Resend key and no Recall key, so no write can mail anyone or start a meeting bot. The backend session can stand this up.
- **Never** run this against the shared dev database. Every row writes sessions.

### Actors

Credentials live in `.env.local`. Never paste them into this file or into a shell that echoes them.

| Actor | Login | Required properties |
|---|---|---|
| COACH | `PW_ORG_ADMIN_LOGIN_*` | Coach of the relationship under test |
| COACHEE | `PW_USER_LOGIN_*` | Coachee of that relationship |
| MEMBER | any third login | In the same organization, not in the relationship |

Use one browser profile per actor, or a private window, so their cookies don't collide.

## 2. Ground truth: the raw stream

In a terminal, hold COACHEE's stream open:

```sh
curl -N -b <coachee cookie jar> -H "x-version: 1.0.0" http://localhost:4000/sse
```

For every row, read the event from the stream:
- event type
- `coaching_relationship_id`
- `coaching_session_ids`
- `coaching_session_series_ids`

Then check the UI.

## 3. Rows

Act as COACH in every row. In each one, COACHEE has the week grid open on the dashboard, and on the session page where the row says so. Check that COACHEE's view updates with no reload, and that MEMBER's stream receives nothing.

| # | COACH does | COACHEE sees | Event |
|---|---|---|---|
| 1 | Schedule a one-off session | It appears in the grid and, if next, in the Next session card | That session's id; series ids `[]` |
| 2 | Move it to another day | It moves; the open session page shows the new time | Same session id |
| 3 | Cancel it, with COACHEE's session page open on it | It leaves the grid. The open page stays up read-only (section 4) | That session's id |
| 4 | Move one session of a series | It moves | That session's id; series ids name its series |
| 5 | Create a weekly series | All its sessions appear | Every new session id plus the series id |
| 6 | Reschedule the whole series | Old times disappear, new times appear | The moved, created and removed ids; the series id |
| 7 | "Reschedule from here" on a later session | The split shows from that session on | Both series ids |
| 8 | Cancel a series that has past sessions | Upcoming sessions disappear; past ones stay as one-offs | Both the cancelled and the detached session ids |
| 9 | Save a series reschedule with no changes | Nothing changes | **No event** |
| 10 | Any row above, with a second COACH tab open | The second COACH tab updates too | Same as that row |
| 11 | Turn off COACHEE's network (or sleep the laptop), do a schedule write as COACH, then reconnect | Once the stream reopens, the grid shows the change without a reload | None replayed; the client refetches on reconnect |

For every row, also check:
- The UI updates within about a second.
- No new console errors.
- Refetches stay within mounted session, series and goal-progress reads, with no request storm. The acting tab refetching twice (its own write plus the event) is expected.

## 4. A session cancelled while its page is open

COACHEE has the session page open, with notes typed, a topic, an action and an agreement on an earlier session in the panel. COACH cancels. (An action or agreement on the session itself blocks the cancel, so delete those first.)

| # | COACH does | COACHEE's open page shows |
|---|---|---|
| 1 | Cancel a one-off session | Banner "This session was canceled." with "Back to dashboard" |
| 2 | Cancel the series the session belongs to | Banner "This session's series was canceled." |
| 3 | "Reschedule from here" on an earlier session so this one gets no slot | Banner "This session was removed when its series was rescheduled." |
| 4 | Open the cancelled session's URL in a fresh tab | A full page, "This session is no longer scheduled", with the banner's sentence and a way to the dashboard. Not "Not Found" |
| 5 | Open a session id that never existed | "Coaching Session Not Found", as before |

On the open page after row 1, 2 or 3, check that nothing can be changed and nothing writes:
- The title is plain text, with no click-to-edit.
- Notes stay visible but take no typing, paste or drop. The toolbar is inactive, the link menu doesn't open, and image remove, drag-move, alt text and the code-block language picker are gone. Selecting text shows no "Add as…" menu.
- In the network panel, the notes websocket closes and doesn't reconnect, and no collab token is requested.
- Topics: no add box, editing, reorder, status, delete or "Insert into notes".
- Goals, Agreements and Actions: no Add button. Cards keep their content, but have no status menu, Edit, Delete or goal unlink, including the Due tab's actions from earlier sessions.
- Suggested actions show with no Accept, Edit, Dismiss or Restore, and no Scan button.
- The header has no Join, and ⋯ has only **Copy session link**. Copying and the transcript toggle still work.
- A later network blip or 5xx doesn't make the page editable again.
- "Back to dashboard" goes to the dashboard, where the session is gone from the grid.

## 5. Being told a session was canceled

Needs a backend with `GET /users/{user_id}/coaching_session_cancellations`. COACHEE has the dashboard open. COACH cancels upcoming sessions from their own.

| # | COACH does | COACHEE's dashboard shows |
|---|---|---|
| 1 | Cancel a one-off session | With no reload, a message that stays: `<COACH's first name> canceled your session on <day, date> at <time>.`, in COACHEE's time zone |
| 2 | Cancel a series | One message: `<first name> canceled your recurring sessions, starting with <the first one canceled>.` |
| 3 | Move a session, or reschedule a series | No message |
| 4 | Cancel while COACHEE is signed out | The message when COACHEE next opens the dashboard |

- COACH gets no such message for their own cancellations.
- `OK` closes only its own message, and it stays gone after a reload and in a new tab.
- Closing it another way, such as with Escape, keeps it away in this tab only. A new tab shows it again.
- If COACHEE has a scheduling or Review dialog open, the message waits until it closes.
- With COACHEE's dashboard on another organization, the message waits until they switch back.
- In a colleague relationship, whoever didn't cancel gets the message.
- At 360px wide, the page's last buttons can still be scrolled clear of it.
