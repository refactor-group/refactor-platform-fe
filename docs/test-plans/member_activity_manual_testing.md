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
| 2.1 | As the admin, open Members | Under each member's email, one muted line of activity. Lines appear together once read, with no "No activity yet" flash first |
| 2.2 | Look at A | A green dot, "Active now", then "· Last login …" |
| 2.3 | Look at B | "Last active N days ago · Last login N days ago", the login older |
| 2.4 | Look at C | "Last active …" with no login part |
| 2.5 | Look at D | "No activity yet" |
| 2.6 | Look at E | "Never logged in", even if it has a row |
| 2.7 | Set an invite to expired (or use one already expired) | "Never logged in" beside the Invitation Expired badge |
| 2.8 | Leave the page open more than 5 minutes with A idle (no tab of A's open) | A changes from "Active now" to "Last active 6 minutes ago" or later, without a reload |
| 2.9 | As the admin, watch Network on load | One `GET /organizations/{id}/user_activity`, 200 |
| 2.10 | Sign in as the plain member and open Members if reachable | No activity lines, and no `user_activity` request in Network |
| 2.11 | Stop the backend's activity route (or point at a backend without rs#593) and reload as admin | Members still load with no activity lines and no error toast |
| 2.12 | Dark theme and a phone width (390 px) | The line stays readable and wraps under the email without overlapping the ⋯ menu |
| 2.13 | With Members open, switch the display zone: answer the "You seem to be on …" prompt, or pick the other zone in Show times in | Every line stays exactly the same, and the page doesn't reload or flash |
| 2.14 | At the same moment, open Members in a second browser whose OS zone is far away (for example Asia/Tokyo) | Its lines match the first browser's exactly |
| 2.15 | Change your profile time zone in Settings, then go back to Members | The lines are unchanged |
