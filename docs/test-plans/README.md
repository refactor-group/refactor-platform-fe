# Manual Test Plans

Procedures for checking a feature in a real browser against a running backend: by hand, or
driven through Playwright MCP. Automated tests (Vitest, the mocked Playwright specs in
`__tests__/e2e/`) are separate; see `docs/testing/frontend-testing-strategy.md`.

Pick a plan by what your change touches, check its **Needs** column before starting, and
report results in the PR, commit or coordination board, never in the plan.

## Index

| Plan | Covers | Run when | Needs | Backend counterpart (`refactor-platform-rs/docs/test-plans/`) |
|---|---|---|---|---|
| [relationship_access_manual_testing.md](relationship_access_manual_testing.md) | What each viewer (coach, coachee, non-participant, org admin, SuperAdmin, removed member) sees or can use, on every surface, linked to the backend access matrix rows | Any change to role gating, permissions or org membership rules; rs#399 phases | Backend fixture from the counterpart; email off | `relationship_access_manual_testing.md` |
| [colleague_relationships_manual_testing.md](colleague_relationships_manual_testing.md) | Colleague relationships: creating one (Pair with…, Add member), labels with no coach or coachee words, scheduling and actions for both colleagues, the Actions badge and filters, header presence, changing a relationship's kind, removed-colleague refusals, no suggestions, meeting link and zone, emails | rs#399 phases 4 and 5, and any colleague change | Phase 4 backend (phase 5, rs#517, for section 3.10); **mock Resend** (`RESEND_BASE_URL`); the counterpart's fixture | `relationship_access_manual_testing.md` (KIND, including KIND-28 to KIND-44, SES-46, SER-24 to SER-26, TRN-30/31, JOB-06, MAIL-15, SCHED-17 to SCHED-20) |
| [member_role_change_manual_testing.md](member_role_change_manual_testing.md) | Members page: granting and revoking org admin, the self-row lockout, the last-admin refusal, keeping other org memberships, a role change reaching an open tab | Members page, org roles, the auth store | A sole-admin org and a multi-org member | `organization_member_role_change_manual_testing.md` |
| [week_grid_manual_testing.md](week_grid_manual_testing.md) | The dashboard week grid: cards, the card menu, drag to move with Undo, working hours, phone agenda | The week grid or dashboard session cards | Email off, except Part 8 and Part 9 step 5 (Jim→Jim relationship only) | |
| [time_zone_manual_testing.md](time_zone_manual_testing.md) | Showing times in the browser's zone: the week grid's chip and its Show times in menu, switching both ways without a loading flash, the day boundary, the override ending, two tabs, scheduling and due dates under the override, a browser reporting UTC, phone, keyboard | The time zone chip or menu, the display zone, anything that formats a session time or due date | Email off; a coach with a Chicago profile and a coachee; seeded sessions this week (see its prerequisites); an emulated browser zone | |
| [next_session_card_manual_testing.md](next_session_card_manual_testing.md) | The dashboard's Today's Briefing panel and Next session card: which session, the headline and when line, At a glance rows and links, actions due matching the Due tab, overdue on the Actions page, empty, loading and error, phone, Dark | The briefing panel, the Next session or goals card, actions due or overdue rules | Email off; seeded sessions this week (see its prerequisites) | |
| [your_tasks_manual_testing.md](your_tasks_manual_testing.md) | The Your tasks today and Your tasks this week cards, the work-through dialog, the week grid's Prepare pill, and readiness | The briefing cards, the dialog, the week grid's readiness or Prepare pill, the Due-tab rule, or `StepDialog`'s grouped rail | Email off; seeded sessions this week, including topics added by the other person (see its prerequisites); a coach and a coachee login | |
| [session_countdown_manual_testing.md](session_countdown_manual_testing.md) | The countdown on the coaching session page: before the start, while it runs, overtime for someone who stayed, leaving and coming back, two participants, canceled, phone, Dark, screen reader | The session page header or its meta line, session timing | Email off; a short session seeded to start soon (see its prerequisites); a coach and coachee login | |
| [new_session_dialog_manual_testing.md](new_session_dialog_manual_testing.md) | The New session dialog: Who (emails, choosing the organization), When, Repeat, the overlap step, submit and its errors, and Reschedule (move mode) | Scheduling, rescheduling, the StepDialog shell | Email off; a seeded coach with five coachees | |
| [session_schedule_live_updates_manual_testing.md](session_schedule_live_updates_manual_testing.md) | The other participant's open grid, dashboard and session page updating live when sessions or series are scheduled, moved or cancelled; catching up after a dropped stream; a session page going read-only when its session is cancelled | The `coaching_sessions_changed` handler, SSE reconnect, schedule writes, the cancelled-session 410 | Backend with `coaching_sessions_changed` (rs#555) and the 410 (rs#558); scratch database, email off; three logins | |
| [resend_calendar_invite_manual_testing.md](resend_calendar_invite_manual_testing.md) | Resend invite for a series or one-off from the session menu: gating, and a clean calendar afterwards | Resend invite, `.ics` invites | **Sends real email**, only to the allowed pair the plan names; reminder template blank | `ics-calendar-invites-manual-test-plan.md` |
| [transcript_suggestions_ui_manual_testing.md](transcript_suggestions_ui_manual_testing.md) | Suggested actions in the Actions panel: live arrival, accept, edit, dismiss and restore per role, phone, dark mode, keyboard | Suggested actions, transcript scan | A real transcript; live SSE (the mocked specs can't cover it) | `transcript_suggestions_manual_testing.md` |
| [coaching_session_images_manual_testing.md](coaching_session_images_manual_testing.md) | Images in coaching notes: add, render, delete, undo, alt text, failures, a second participant | The notes editor, note images | **By hand only**: Playwright can't reach the collaborative editor | `coaching_session_images_manual_testing.md` |
| [design_system_manual_testing.md](design_system_manual_testing.md) | The design-system layers: tokens and themes, primitives, status components, toasts and their copy, the header | Shared UI primitives, tokens, toast copy | Email off; run in Light and Dark | |

## Adding a plan

- Name it `<feature>_manual_testing.md`, and add a row here in the same PR.
- State the prerequisites up front: backend branch, email on or off, fixture, logins (by
  `.env.local` variable, never the values).
- For a feature with a backend plan, name it as the counterpart and don't re-run its checks.
- Keep the plan static: it is a procedure, not a log.
