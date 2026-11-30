# Test Plan: Live Updates When Sessions Are Scheduled, Moved or Cancelled

Checks that the `coaching_sessions_changed` event reaches the other participant's open pages, so their week grid, dashboard and session page update without a reload. It also checks that a dropped stream catches up after it reconnects.

Record results wherever the run is reported (PR, commit body, coordination board), never in this file.

---

## 1. Prerequisites

- Frontend on `http://localhost:3000`, backend on `http://localhost:4000`.
- **Backend:** built from a branch that has `coaching_sessions_changed` (rs#555 or later). Before starting, run a quick schedule write and confirm the event shows up in the raw stream (section 2). If it doesn't, the binary predates the branch.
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
| 3 | Cancel it, with COACHEE's session page open on it | It leaves the grid. Until the backend answers 410 for cancelled sessions, the open page shows "Coaching Session Not Found" (accepted for now) | That session's id |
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
