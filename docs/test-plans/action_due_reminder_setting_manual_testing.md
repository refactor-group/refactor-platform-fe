# Test Plan: Action Due Reminder Switch (Frontend)

Companion to the backend plan at
`refactor-platform-rs/docs/test-plans/action_due_reminder_email_manual_testing.md`. That plan covers
the digest email, who gets it, and the notification settings API. This plan covers only the
"Action due reminders" switch in Settings → Notifications.

Record results wherever the run is reported (PR, commit body, coordination board), never in this file.

---

## 1. Prerequisites

- Frontend running from this branch, backend on `http://localhost:4000` built from a branch with
  `action_due_reminder_email_enabled` (`feat/action-due-reminder-email`). Start the backend with
  `ALLOWED_ORIGINS` including the frontend's origin.
- A scratch database migrated for that branch. Never migrate the shared dev database.
- Email off. Flipping the switch sends no email, and the digest sweep isn't part of this plan.
- psql against the scratch database, for case 2.1.

### Actors

Credentials live in `.env.local`; never paste them here.

| Variable prefix | Required properties |
|---|---|
| `PW_USER_LOGIN_*` | Any user |

---

## 2. Cases

| # | Steps | Expect |
|---|---|---|
| 2.1 | Delete the user's row from `refactor_platform.user_notification_settings`, sign in, open Settings → Notifications | Two switches, "Suggested actions" then "Action due reminders", both on. They appear together once loaded, with no off-then-on flicker |
| 2.2 | Turn Action due reminders off, watching Network | One `PUT …/notification_settings`, body exactly `{"action_due_reminder_email_enabled":false}`, 200. The switch moves at once. No toast |
| 2.3 | Reload | Action due reminders is still off; Suggested actions is still on |
| 2.4 | Turn it back on, then reload | One PUT with `true`; on after the reload |
| 2.5 | Turn Suggested actions off, then reload | Only Suggested actions changed; Action due reminders keeps its state. Turn Suggested actions back on |
| 2.6 | Throttle Network (DevTools "Slow 4G", or delay the PUT with a Playwright route). Flip Suggested actions, then flip Action due reminders while the first PUT is pending | The second click does nothing: one PUT in Network, Action due reminders doesn't move. Once the PUT lands, Action due reminders takes clicks again |
| 2.7 | The same, the other way: flip Action due reminders, then Suggested actions while pending | Same as 2.6 with the roles swapped |
| 2.8 | With the page loaded, make the PUT fail: block the `notification_settings` URL in DevTools request blocking, or stop the backend. Flip Action due reminders | Toast "Couldn't save that change · Try again"; the switch goes back to its saved state. Unblock (or restart) and flip again: it saves |
| 2.9 | Point the frontend at a backend built from `main` (no new field), open Settings → Notifications, and flip Action due reminders | It shows off before the click. The PUT answers 422; the same error toast, and the switch goes back to off. Flipping it while a Suggested actions save is pending does nothing. This is why the backend deploys first |
| 2.10 | Stop the backend and reload Settings → Notifications | "Couldn't load your notification settings. Refresh to try again." and no switches |
| 2.11 | Keyboard only: Tab to each switch and press Space | Focus ring on the switch; Space flips it and saves as in 2.2. A screen reader names each switch by its label |
| 2.12 | Dark theme, and a phone width (390 px) | Both descriptions wrap under their labels without pushing the switches off the row or out of line with each other |
| 2.13 | Sign in as someone who is only ever coached. Open the account menu and choose Settings. Then do the same as a coach | The coachee lands on Notifications, and it is the only page listed, in the sidebar and in the phone tabs. The coach lands on Scheduling, with Notifications and Meetings listed too |
