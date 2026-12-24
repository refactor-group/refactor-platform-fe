# Test Plan: Relationship Access in the UI (Frontend)

Companion to the backend access matrix at
`refactor-platform-rs/docs/test-plans/relationship_access_manual_testing.md` (rs#399).

The backend plan records what every route answers per caller. This plan records what each
viewer **sees and can use** in the browser, and links each row to the backend rows it relies
on. Run it in Playwright after rs#399 phases 3 and 6, and whenever a role rule changes.

It does not re-run the backend matrix. Status codes are checked here only where the UI must
handle a refusal.

Record results wherever the run is reported (PR, commit body, coordination board). Do not
write them into this file.

---

## 1. Prerequisites

- Frontend on `http://localhost:3000`, backend on `http://localhost:4000`.
- **Fixture:** the backend plan's cast and rows (its sections 2 and 3): O1, O2, `COACH`, `COACHEE`,
  `OTHER_COACH`, `MEMBER`, `ADMIN`, `OUTSIDER`, `SUPER`, `REMOVED`, R1–R3, S1–S3, SR1, A1–A6, G1,
  G2, AG1, T1, T2, SG1, SG2. Put `kumquat` in bodies and titles, as that plan says.
- **Extra for this plan:**
  - S1 is today, at least an hour away.
  - `SP1`: a session in R1 dated yesterday or earlier, for the after-session lock rows (DASH-13,
    TOPIC-06, PANEL-07, PANEL-08, GAP-01). Create it as COACH with `POST /coaching_sessions`
    before the run; the backend accepts a past date. Give it one agreement, one action and one goal
    link so the lock has something to hide.
  - SG1 and SG2 need a transcription on S1 (backend `TRN` prerequisites).
  - Section 3.10 has its own setup.
- **Email:** leave Resend unconfigured (`RESEND_API_KEY` unset). Several rows create, move or cancel
  sessions.

### Harness warnings

Each of these has produced a false result before:

1. **Prove the response recorder works before trusting a clean run.** Record backend responses with
   `page.on('response')` registered in the same `browser_run_code_unsafe` call that navigates, then fetch a
   known 404 (`GET /notes/<random uuid>`) and confirm it is recorded. A listener left over from an
   earlier call can silently record nothing.
2. **Log in through the form, and wait for the page to settle first** (`waitForLoadState('networkidle')`).
   A click before hydration does nothing, and the test then times out on the dashboard URL.
3. **Switch users with `clearCookies()` plus `localStorage.clear()`.** The auth store is persisted;
   cookies alone leave the previous viewer's role in place.
4. **Drive another user's changes with curl, not `page.request`.** It shares the page's cookie jar
   and replaces the session under test. Use the backend plan's `login` and `call` helpers.
5. **Credentials live in `.env.local` or the backend plan's fixture.** Never paste them into this
   document.

---

## 2. How to read the tables

- **Viewer** is the logged-in fixture user. Org-wide rules (`isACoach`) count a user as a coach
  if they coach **anyone** in the selected org.
- **Expected** describes what is visible or usable. "Hidden" means absent from the DOM, not
  disabled.
- **BE** lists the backend rows the control calls. A UI row passes only if its BE rows still hold.
- **Generic denial page:** "Access Denied" is the ForbiddenError view, with **Go Back** and
  **Go to Dashboard**.

---

## 3. Matrix

### 3.1 Dashboard (`DASH`)

| ID | Control | Viewer | Expected | BE |
|---|---|---|---|---|
| DASH-01 | Week panel **Schedule session** | COACH | Shown | SES-09 |
| DASH-02 | Members page **Add member** (User menu **Members**) | ADMIN | Shown | ORG-01 |
| DASH-03 | Week panel **Schedule session** | COACHEE, MEMBER | Hidden | SES-10 |
| DASH-04 | Next session card, no session left this week | COACH | "No more sessions this week." and "Check back on Monday." plus **Schedule a session** | SES-27 |
| DASH-05 | Next session card, no session left this week | COACHEE | Same copy, no button | SES-28 |
| DASH-06 | Reschedule for S1 on the week grid card menu (the Next session card has no Reschedule) | COACH, COACHEE | COACH: shown. COACHEE: hidden | SES-15, SES-16 |
| DASH-07 | Goals card for S1 | COACH: "{Coachee}'s active goals"; COACHEE: "Your active goals" | Both list G1 | GOAL-19 |
| DASH-08 | Week grid: **Schedule session**, person filter, empty-day **Schedule on {day}** | COACH, COACHEE | COACH: shown; the filter lists only people COACH coaches. COACHEE: hidden | SES-09, REL-01 |
| DASH-09 | Week grid card S1: drag to move, phone **Move** | COACH, COACHEE | COACH: movable; a move sends `PUT /coaching_sessions/S1`. COACHEE: not movable | SES-15, SES-16 |
| DASH-10 | Card menu on S1 (right-click or long press) | COACH | Open session, Reschedule…, Copy session link, Resend invite, Cancel session… | SES-15, SES-21, SES-24 |
| DASH-11 | Card menu on an SR1 session | COACH | Also View series, Edit series…, Resend series invite, Cancel series… | SER-06, SER-10, SER-12, SER-14 |
| DASH-12 | Card menu on S1 or SR1 sessions | COACHEE | **Open session** only | SES-16, SER-09 |
| DASH-13 | Card menu on past session SP1 | COACH | Open session and **Remove session…** only | SES-21 |
| DASH-14 | Week grid with the week read failing (block `/users/*/coaching_sessions` with `page.route`) | COACH | **Schedule session** visible but disabled, no card is movable, no empty-day button | |

### 3.2 New session dialog (`NEW`)

| ID | Control | Viewer | Expected | BE |
|---|---|---|---|---|
| NEW-01 | Who list | COACH | COACHEE only. REMOVED (R3) is not offered: scheduling with someone who left the org is refused (MEM-10) | REL-01, SES-09 |
| NEW-02 | Dialog entry points | COACHEE | None: Schedule session and Schedule on {day} are both hidden (DASH-03, DASH-08) | SES-10 |
| NEW-03 | Clash step: one overlapping session the viewer coaches | COACH | Prompt "Choose a new time for {name}, or keep both.", day circles and time chips to move the other session, and the button "Or keep both at {time}" | SES-15 |
| NEW-04 | Submit | COACH | `POST /coaching_sessions` (or `/coaching_session_series` when repeating) returns 200, and the session appears on the grid | SES-09, SER-01 |

### 3.3 Session page header (`HDR`)

| ID | Control | Viewer | Expected | BE |
|---|---|---|---|---|
| HDR-01 | Title edit | COACH, COACHEE | Both can edit; the change persists after reload | SES-19 |
| HDR-02 | Join, no meeting URL | COACH, COACHEE | Disabled **Join** pill. COACH's tooltip says "Set up a Google Meet link in Settings → Integrations", COACHEE's "Your coach hasn't added a meeting link yet". The transcript panel gives each the same advice, with a link to Settings only for COACH | |
| HDR-03 | Join, with URL, idle | COACH | **Join on Google Meet** opens the meeting and starts transcription in one click. With an existing transcription, "Replace existing transcription?" first, with **Join without recording** | TRN-19 |
| HDR-04 | Join, with URL, idle | COACHEE | **Join on Google Meet** only opens the URL; no recording controls, and ⋯ has only **Copy session link** | MEET-04 |
| HDR-05 | Join while recording | COACH, COACHEE | Join only opens the meeting, and reads **Rejoin** after your own click while the session runs. COACH: ⋯ › **Stop recording…** (confirm first). COACHEE: no Stop recording | TRN-18, TRN-20 |
| HDR-05a | Join after the session ended, no live recording | COACH, COACHEE | Disabled **Join on Google Meet** (never **Rejoin**), tooltip "This session has ended"; clicking opens nothing. A cancelled session shows no Join | |
| HDR-06 | Transcript panel and download | COACH, COACHEE | Both see and download TR1 | TRN-01, TRN-03 |
| HDR-07 | Person pill, with the other participant in a second browser context | COACH, COACHEE | The pill under the title shows only the other participant. A green dot sits on its avatar only while they have the page open. Clicking the pill opens their summary with Last seen and Local time | |

### 3.4 Topics (`TOPIC`)

| ID | Control | Viewer | Expected | BE |
|---|---|---|---|---|
| TOPIC-01 | Add, edit any topic, reorder, Discussed, Defer | COACH, COACHEE | All usable on S1 | TOP-03, TOP-05 to TOP-07, TOP-16 |
| TOPIC-04 | **Delete topic** on T1 (authored by COACH) | COACH, COACHEE | COACH: shown. COACHEE: hidden | TOP-09, TOP-11 |
| TOPIC-05 | **Delete topic** on T2 (authored by COACHEE) | COACH, COACHEE | Shown to both | TOP-09, TOP-10 |
| TOPIC-06 | Add topic on past session SP1 | COACH, COACHEE | Field and button visible but disabled for both | |
| TOPIC-07 | Live update | COACHEE adds a topic | It appears in COACH's open S1 tab without a reload | TOP-03 |

### 3.5 Session panel: goals, agreements, actions (`PANEL`)

| ID | Control | Viewer | Expected | BE |
|---|---|---|---|---|
| PANEL-01 | Goals: add, link, unlink, edit | COACH, COACHEE on S1 | All usable. The link picker lists only R1 goals: G1, never G2 | GOAL-06, GOAL-10, GOAL-13, GOAL-14, GOAL-27 |
| PANEL-02 | Agreements: add, edit, delete | COACH, COACHEE on S1 | All usable | AGR-05 to AGR-07 |
| PANEL-03 | Actions: add, edit body, status, due date, delete | COACH, COACHEE on S1 | All usable | ACT-28 to ACT-31 |
| PANEL-04 | Action assignee picker | COACH, COACHEE | Offers exactly COACH and COACHEE | ACT-36 |
| PANEL-05 | Action goal picker | COACH, COACHEE | Lists only R1 goals | GOAL-27 |
| PANEL-06 | Actions list on S1 | COACHEE | A1, A2 and A3, including coach-assigned A1 | ACT-14, ACT-15, ACT-18 |
| PANEL-07 | After-session lock on SP1 | COACHEE | Panel **Add** hidden; goal Edit/unlink, agreement Edit/Delete and action Delete hidden. Action status, due date, assignee and body still editable | |
| PANEL-08 | After-session lock on SP1 | COACH | Nothing hidden | |
| PANEL-09 | Brand-new session, no note yet | COACH, COACHEE | Editor mounts, no error toast, no backend response ≥ 400 | JWT-01 |
| PANEL-10 | Live update | COACH creates an action assigned to COACH | It appears in COACHEE's open S1 panel without a reload | SSE-02 |

### 3.6 Suggested actions (`SUG`)

| ID | Control | Viewer | Expected | BE |
|---|---|---|---|---|
| SUG-01 | SG1 (coach-only): Accept, Edit, Dismiss | COACH | Shown and usable | TRN-11, TRN-15 |
| SUG-02 | SG1 | COACHEE | No buttons; note "Only {coach} can accept or edit this action." | TRN-12, TRN-16 |
| SUG-03 | SG2: Accept, Edit, Dismiss | COACHEE | Shown. In Edit, the coach assignee is disabled with "Only your coach can assign an action to themselves." | TRN-13 |
| SUG-04 | Dismissed SG1 | COACHEE | "Only {coach} can restore it", no **Restore** | TRN-16 |
| SUG-05 | Scan transcript | COACH, COACHEE | Both can start a scan | TRN-09 |

### 3.7 Actions page (`ACTS`)

| ID | Control | Viewer | Expected | BE |
|---|---|---|---|---|
| ACTS-01 | **My Actions** / **Coachee Actions** toggle | COACH, COACHEE | COACH: shown. COACHEE: hidden | ACT-01, ACT-06 |
| ACTS-02 | Both toggle views, Assignment set to All | COACH | Only R1 and R3 actions (A1–A3, A6); never A4 or A5 | ACT-01 |
| ACTS-03 | Assignment set to All | COACHEE | A2, A3 and A5. **Not A1 or A4** (see INT-01) | ACT-02 |
| ACTS-04 | Relationship filter | COACHEE | Lists only R1 and R2. Picking R1 shows A2 and A3 | ACT-08 |
| ACTS-05 | Kanban drag, edit, delete on a listed card | COACH, COACHEE | Usable on every card shown | ACT-29 to ACT-31 |
| ACTS-06 | `/actions?view=coachee_actions` typed by hand | COACHEE who coaches no one | Only their own actions, no crash and no denial page: in their relationships the coachee is themselves, so `assignee=coachee` answers 200 (since rs#314) | ACT-06 |

### 3.8 Members and admin (`ADM`)

| ID | Control | Viewer | Expected | BE |
|---|---|---|---|---|
| ADM-01 | User menu **Members** | all | Shown to ADMIN and SUPER only | |
| ADM-02 | User menu **Organizations** | all | Shown to SUPER only | |
| ADM-03 | User menu **Settings** | all | Shown to everyone. Opens on Scheduling for people who can schedule sessions; the rest land on Notifications, the only page listed for them | |
| ADM-04 | `/organizations/O1/members` | COACH, COACHEE, MEMBER | 404 page | REL-07 |
| ADM-05 | Members page, By relationship: R1–R3's coachees nest under their coaches with **Coaching** pills; All people's **Coached by** names each coach | ADMIN, SUPER | Lists every relationship pairing | REL-05, REL-06 |
| ADM-06 | Member row **⋯**: Pair with other member, Change relationship type, Grant/Revoke organization admin access, Remove from organization, Delete account… | ADMIN | All shown on others (Resend invitation first on an expired invite). On their own row only Pair with other member and Change relationship type | REL-15, ORG-03 to ORG-07 |
| ADM-07 | `/admin/organizations` | anyone but SUPER | 404 page | |
| ADM-07b | `/admin/organizations`, with one organization archived | SUPER | Two choices, **All** (chosen) and **Archived**. All lists every organization, with an Archived badge on that one; Archived lists only that one | |
| ADM-08 | `/members/{other id}/profile` | any | "You can only update your own profile." | |
| ADM-09 | `/settings` typed in the address bar | all | Opens Scheduling for people who can schedule sessions, Notifications for the rest. The same when signed out first and logging in from there | |

### 3.9 Non-participants (`DENY`)

| ID | Control | Viewer | Expected | BE |
|---|---|---|---|---|
| DENY-01 | Open the S1 URL | MEMBER, OTHER_COACH, ADMIN, SUPER, OUTSIDER | "Coaching Session Access Denied" page, no toast, no crash. Every backend response is 403 (session, collab token, recording, transcriptions) | SES-05, JWT-02, TRN-21 |
| DENY-02 | **Go to Dashboard** from DENY-01 | same | Lands on `/dashboard` for the viewer's own org | |
| DENY-03 | Search for `kumquat` | MEMBER, ADMIN | No hits from R1–R3 | SRCH-04 |
| DENY-04 | Search for `kumquat` | SUPER | A1–A6 | SRCH-05 |
| DENY-05 | Open session menu | MEMBER | No R1 entries | SES-32 |

### 3.10 Removed members (`MEM`, phase M)

Phase M makes a user's own lists leave out relationships in orgs they no longer belong to (backend rows
marked `[membership]`).

**Most of the FE was already scoped this way:**
- The org switcher lists only current memberships.
- The dashboard, week grid and Actions page read with the selected org.

**Only two FE reads use the unscoped self lists:**
- the New session dialog's history and busy times;
- the Actions page's session context.

**Setup** (destructive, run last or on disposable data):
1. Give COACH a `User` role in O2 (`ORG-03` against O2).
2. Create relationship R5 (COACH to OUTSIDER, O2) and a session S5 at a different hour on S1's day.
3. Run MEM-09 to MEM-17 now, while COACH is still in O1. They need `SR3`, a series in R3 created before REMOVED was removed (`ORG-04` for REMOVED).
4. Then remove COACH from O1 (`ORG-04` with COACH's id).
5. Separately, use REMOVED, who holds no role anywhere.

| ID | Control | Viewer | Expected | BE |
|---|---|---|---|---|
| MEM-01 | Org switcher | COACH (removed from O1) | O2 only. A persisted O1 selection is replaced on load | ORG-04 |
| MEM-02 | Dashboard and week grid on S1's day | COACH | S5 only; no S1, S3 or SR1 sessions | SES-27, SES-30 |
| MEM-03 | New session dialog with OUTSIDER, at S1's time | COACH | **No clash** with S1, since S1 is in the left org. At S5's time the clash step still appears | SES-27, SES-30 |
| MEM-04 | Actions page | COACH | Only R5 actions; nothing from R1 or R3 | ACT-20, ACT-21 |
| MEM-05 | Open the S1 URL | COACH | "Coaching Session Access Denied" page | SES-05 |
| MEM-06 | Search for `kumquat` | COACH | No R1 or R3 hits | SRCH-06 |
| MEM-07 | Log in | REMOVED (no org) | Toast "Your account has no access yet · Contact support". The dashboard shows no sessions | REL-17, SES-30, ACT-21 |
| MEM-08 | Open the S3 URL | REMOVED | "Coaching Session Access Denied" page | SES-06 |
| MEM-09 | Card menu on an S3 or SR3 session | COACH, while REMOVED is out of O1 | **Open session**, **Copy session link**, **Cancel session…** (and **Cancel series…** on SR3). No **Resend invite** / **Resend series invite**, Reschedule… or Edit series…. A short note in the menu says REMOVED is no longer in the organization | SES-21, SER-12, SES-24, SER-14 |
| MEM-10 | New session dialog Who list | COACH | REMOVED is not offered | SES-09 |
| MEM-11 | Week grid and upcoming card on S3 | COACH | S3 is not draggable, has no phone **Move**, and the upcoming card has no **Reschedule** | SES-15 |
| MEM-12 | Clash step, when the overlap is S3 | COACH | S3 is not movable: only "Keep both at {time}" | SES-15 |
| MEM-13 | S3 page: action assignee picker | COACH | REMOVED can't be newly assigned. A6 keeps REMOVED as its assignee, and editing A6's body or status still saves | ACT-29, ACT-36 |
| MEM-14 | S3 page: title edit | COACH | Saves | SES-19 |
| MEM-15 | Cancel S3, then cancel SR3 | COACH | Both succeed and disappear from the grid | SES-21, SER-12 |
| MEM-16 | Stale tab: open S3's card menu or the S3 page before removing REMOVED, then try **Reschedule**, **Resend invite** and assigning REMOVED | COACH | Each is refused with an error toast naming REMOVED: "{Name} is no longer in this organization · Ask an admin to add {Name} back". A coach who is also an org admin instead sees "Add {Name} back to schedule sessions" (or "to resend the invite", "to assign actions") and an **Add back** button that opens Add existing member. Nothing changes, no email is sent, and the refused option disappears without a reload. Never "Try again" | SES-24, SER-14, ACT-28 |
| MEM-17 | Accept a suggestion that assigns REMOVED (with a transcription on S3) | COACH | REMOVED can't be chosen as assignee; a stale accept gets the MEM-16 toast | TRN-11 |

The phase M email rules (MAIL-01, MAIL-03 to MAIL-09, MAIL-11) have no UI surface; the backend plan covers them.
In short: scheduled, rescheduled, resent and action-assigned emails go to current members only, while
cancellation emails (MEM-15 included) still reach both participants so a removed member's calendar is cleaned up.
Neither does `GET /users/{self}/goals`, which phase M also scopes: the FE never calls it, and session goals are read per relationship.

### 3.11 Confirmed as intended (`INT`)

Two behaviors look inconsistent but are intended. These rows pin them so nobody "fixes" one.

| ID | Control | Viewer | Expected | BE |
|---|---|---|---|---|
| INT-01 | Coachee sees only own and unassigned actions on the **Actions page**, but every action of the session elsewhere | COACHEE | **Actions page:** A2, A3, A5; never A1 or A4. **S1 panel:** A1, A2, A3. **Search:** A1–A5. A live `action_created` for a coach-assigned action shows in the panel | ACT-02, ACT-08, ACT-15, ACT-18, SRCH-02, SSE-02 |
| INT-02 | Org admins see relationships but not their content | ADMIN, SUPER | **Members page:** the R1–R3 pairings (ADM-05). **The S1 URL:** "Coaching Session Access Denied" (DENY-01) | REL-05, REL-06, REL-09, SES-05 |

### 3.12 Known UI gaps (`GAP`)

Recorded as they are today. Each is a UI inconsistency, not an access hole: the backend decides
every write. Re-check them when the rule they touch changes.

| ID | Behavior | Viewer | Expected today | BE | Issue |
|---|---|---|---|---|---|
| GAP-01 | The note editor's "Add as …" selection bubble ignores the after-session lock | COACHEE on SP1 | The agreement, action or goal add form opens and saves, although the panel's **Add** is hidden | AGR-05, ACT-28 | [#545](https://github.com/refactor-group/refactor-platform-fe/issues/545) |
| GAP-02 | The topic delete toast's **Undo** is shown to the coach after deleting T2 | COACH | Undo returns 404, the toast "Couldn't restore the topic" appears, and T2 stays deleted | TOP-18 | [#546](https://github.com/refactor-group/refactor-platform-fe/issues/546) |
| GAP-03 | Session panel when the relationship read fails | any participant | The viewer is treated as coachee: no deleting others' topics, coachee Join | | [#547](https://github.com/refactor-group/refactor-platform-fe/issues/547) |
