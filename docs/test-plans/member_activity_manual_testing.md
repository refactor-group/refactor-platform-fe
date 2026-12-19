# Test Plan: Member Activity on the Members Page (Frontend)

Companion to the backend plan at
`refactor-platform-rs/docs/test-plans/user_activity_manual_testing.md`. That plan covers how the
backend records activity, writes it every 60 s, and enforces access. This plan covers only what the
Members page shows.

Record results wherever the run is reported (PR, commit body, coordination board), never in this file.

---

## 1. Prerequisites

- Frontend on `http://localhost:3000`, backend on `http://localhost:4000` built from a branch with
  `GET /organizations/{id}/user_activity` (rs#593). Start the backend with `ALLOWED_ORIGINS`
  including the frontend's origin.
- A scratch database migrated and seeded for that branch. Never migrate the shared dev database.
- Email off.

### Actors

Credentials live in `.env.local`; never paste them here.

| Variable prefix | Required properties |
|---|---|
| `PW_ORG_ADMIN_LOGIN_*` | Admin of the target org |
| `PW_USER_LOGIN_*` | Plain member of the same org (not an admin) |

### Fixture

The target org needs these members. Read `refactor_platform.user_activity` to confirm, and add
rows if the seed lacks them:

| Member | `user_activity` row | Invite |
|---|---|---|
| A | `last_active_at` within the last 5 minutes, `last_login_at` set | accepted |
| B | `last_active_at` days ago, `last_login_at` older | accepted |
| C | `last_active_at` set, `last_login_at` null | accepted |
| D | no row | accepted |
| E | any | pending |

---

## 2. Cases

| # | Steps | Expect |
|---|---|---|
| 2.1 | As the admin, open Members in **All people** at 1440 px | **Last active** and **Last login** columns. Short gray bars fill them while activity loads, then every cell fills at once, with no "No activity yet" flash first |
| 2.2 | Look at A | Last active: a green dot and "Active now". Last login: a bare time, "2 hours ago" |
| 2.3 | Look at B | Last active "N days ago", Last login "N days ago", the login older. No "Last active" or "Last login" prefix in the cells |
| 2.4 | Look at C | Last active set; Last login empty |
| 2.5 | Look at D | Last active "No activity yet"; Last login empty |
| 2.6 | Look at E | "Never logged in", even if it has a row; Last login empty |
| 2.7 | Set an invite to expired (or use one already expired) | "Never logged in" in the row with the **Invitation expired** pill |
| 2.8 | Leave the page open more than 5 minutes with A idle (no tab of A's open) | A changes from "Active now" to "6 minutes ago" or later, without a reload |
| 2.9 | As the admin, watch Network on load | One `GET /organizations/{id}/user_activity`, 200 |
| 2.10 | Sign in as the plain member and open Members if reachable | No `user_activity` request in Network |
| 2.11 | Stop the backend's activity route (or point at a backend without rs#593) and reload as admin | Members still load. Both columns show a faint dash, and one toast "Member activity did not load." with **Try again**; refocusing the tab adds no second toast. Restore the route and press Try again: the cells fill |
| 2.12 | **By relationship** at 1440 px | Last active only, no Last login column; the same words as All people |
| 2.13 | At 1024 px, then 768 px | 1024: both columns. Below 1024: Last login dropped |
| 2.14 | Dark theme and a phone width (390 px) | Each row's second line carries last active ("Admin · 3 hours ago · Coaches 2", "Coaching · Active now" in green); it never overlaps the ⋯ button |
| 2.15 | With Members open, switch the display zone: answer the "You seem to be on …" prompt, or pick the other zone in Show times in | Every cell stays exactly the same, and the page doesn't reload or flash |
| 2.16 | At the same moment, open Members in a second browser whose OS zone is far away (for example Asia/Tokyo) | Its cells match the first browser's exactly |
| 2.17 | Change your profile time zone in Settings, then go back to Members | The cells are unchanged |
