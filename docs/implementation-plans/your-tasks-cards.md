# Your tasks cards and the work-through dialog

Living plan for the Your tasks build.

- Design source: the Claude Design handoff `design_handoff_your_tasks` (Dashboard Week View, turn 11, artboards 11a to 11n, Dec 8, 2026).
- The reviewed plan, with mocks and the answered questions, is at `.lavish/your-tasks/plan.html` (untracked).
- Code read at frontend `c9e5e3d` and backend `73bf6f3`.
- No backend changes, so nothing goes to the collab board.

## Goal

- Two cards in Today's Briefing: **Your tasks today** and **Your tasks this week**. They are one component, given a window.
- One stepped dialog that works through those tasks. It opens from either card, and from the week grid's Prepare pill for a single session.
- Five changes to `StepDialog`. Four are opt-in. The empty circle on unfinished steps shows in every stepped dialog.
- Two kinds of task only: **Prepare** and **Action due**.

## Decided (README, Dec 8). Settled; not reopened here

| Decision | |
|---|---|
| Name | Tasks, not actions, in the UI and in code. "Action" means the Action entity only |
| Cards | Two: today, and the rest of the week |
| Sunday | The week window looks ahead to tomorrow, as the next session card does |
| Readiness | The week grid and these cards share one rule |
| Prepare pill | Opens this dialog for that session, in this change |
| Ready pill | On an upcoming session, opens the same dialog as Prepare, so topics can still be added. A started session's pill opens the session page (Jim, 2026-12-09) |
| Action tasks | Follow the session page's Due tab. Long-overdue actions are handled elsewhere |
| Grouping | The card lists sessions; the dialog lists tasks under session headers |
| Rail marks | An empty circle on every step not done, in every stepped dialog |
| Layout | Four columns: next session, goals, then the two task cards. DOM order is visual order at every width. Test the goals card on desktop and phone (Jim, 2026-12-09) |
| Button label | "Work through them" ("Work through it" for one) |
| Seen topics | Recorded only when "Mark reviewed" is pressed on the topics step. Opening the step does not count |
| Session rows on phones | Below `sm`: name alone on line 1; time, then the summary on line 2, wrapping between parts and never truncating; no chevron; avatar kept (Claude Design, Dec 8) |
| Assigned to | The Action due card's With row becomes "Assigned to": the session page's `AssigneePickerPopover`, then the names ("You", "James", "You and James"; none when unassigned). It saves with the session page's action update (Claude Design, 2026-12-09) |
| Removing yourself | **Superseded by the review rule below (2026-12-09).** Was: the step counts as done and the dialog stays. Hint: "Reassigned to {names}. Add yourself to reopen it." or "Nobody is assigned. Add yourself to reopen it."; adding yourself back reopens it. The dialog keeps its own last write of an action the viewer-scoped list drops, so the step reads Reassigned, not Gone. Someone else removing you still reads Gone (Claude Design, 2026-12-09) |
| Status duration | After the status pill: "since today", "for 1 day", "for {n} days" up to 30, then "since {MMM d}", in calendar days in the user's zone (Claude Design, 2026-12-09) |
| Picker rows on phones | At least 44px tall below `sm` (`min-h-11 sm:min-h-9`), on the session page too (Claude Design, 2026-12-09) |
| Session dialog actions | A pill's dialog lists Prepare first, then exactly the actions the cards list under that session (same claim: an action goes to the first upcoming session it's due before), oldest due first. It always opens on Prepare and reads "1 of {n}" (Jim, 2026-12-09) |
| Action set | The session page's Due tab set as the viewer sees it: `/users/{viewer}/actions?scope=sessions` per relationship, any assignee, any status. Removing yourself keeps the action in the set (Jim and Claude Design, 2026-12-09) |
| Action done | Reviewed: the viewer's `viewer_last_reviewed_at` is at or after the action's `updated_at`. Status doesn't matter, and an open action can be reviewed without completing it. The cards count unreviewed actions (Jim and Claude Design, 2026-12-09) |
| Action confirm | "Mark reviewed" (`POST /actions/{id}/review`) on every action step; supersedes "Mark completed". A status, due date or assignee change in the body also reviews the step, without advancing (Jim and Claude Design, 2026-12-09) |
| Action hint | **Superseded by No done hints (2026-12-09).** Was: "Reviewed." for every reviewed step, whatever reviewed it |
| One verb | Every step's confirm is "Mark reviewed", the topics step included; "Mark prepared" is gone. "Prepare" names only the pill's dialog and the pill (Jim and Claude Design, 2026-12-09) |
| No done hints | A done step's lead is empty; the rail's check is the done signal, and on phones the mark before the title ("Done" or "Not done" for screen readers). Every step done reads "Close". A removed step shows "This no longer needs you." in Muted where the body would be, never in the footer (Jim and Claude Design, 2026-12-09) |
| Pill dialog rail | The session-scope flat rail's rows are selectable, like the grouped rail's (Jim and Claude Design, 2026-12-09) |
| Changed marker | Only for an action reviewed before and changed since: an accent-tint "Changed" pill beside the subline and a 6px Accent dot at the end of its rail row. A never-reviewed action has no marker. Cleared once the step is reviewed again (Jim and Claude Design, 2026-12-09) |
| Action subline | "Action due before {today's\|Friday's} {time} session with {first}" (Jim, 2026-12-09) |
| Amber | A card row's actions part turns amber only for an open action due today or overdue; a completed action waiting for review never does (Jim and Claude Design, 2026-12-09) |

README points settled by reading it closely:

- Due uses the action card's `DueDatePicker` pill in every state (Jim, 2026-12-09).
- Focus moves to the step heading on step change in Your tasks only (`focusKey`). The other dialogs keep focus where it is (Jim, Dec 8).
- The row settle adds two motion tokens, `animate-row-settle` and `animate-row-collapse`, documented in `design-system.md` (Jim, Dec 8).
- A session under way follows the same readiness rule; its pill still opens the session page, since there's nothing left to prepare (Jim, Dec 8).
- Close goes last in the tab order, in Your tasks only (`closeLast`). The other dialogs are unchanged (Jim, Dec 8).
- Errors are toasts, not the banner in screenshot 09 (Jim, Dec 8). The app reports failed saves with `toast.error`, and nothing new is built.
- Prompt item 7 (the Well background): topic rows are already `bg-card` with a border (`topic-section-content.tsx:153`), so nothing changes there.

## Answered by Claude Design (via Jim, Dec 8)

| # | Question | Answer |
|---|---|---|
| Q5 | Does adding the first topic finish an "Add topics" step? | No. The step stays open until Mark reviewed. Ready counts as done only when the session was already Ready at open and still is |
| Q6 | Mark reviewed on a topics step with no topics but text in the field? | Enabled when the field holds text |
| Q7 | After a confirm, where does "the next step not done" look? | Forward first, then wrap to the first step not done; stay if none |
| Q8 | A session starts while the dialog is open | Its steps stay unchanged and still count as remaining |

## Architecture

### Reuse map (inventory at `c9e5e3d`)

New code extends what exists. It does not sit beside it. Every handoff quotes the rows it touches.

| Need | Reuse (extend where noted) | Do not create |
|---|---|---|
| Sunday look-ahead | The inline rule in `use-next-session.ts:38-52` moves into `lookaheadEnd`; `weekOf`, `CURRENT_WEEK`, `useWeekAt` | A second copy of the "tomorrow is in next week" rule |
| Time and date text | `timeOfDay` ("h:mm a"), `shortDate` ("LLL d"), `shortDay` / `listDate`, `sessionStartIn`, `minutesUntil`, `relativeStartText`, `relativeDayText`. Add one `weekdayDate` ("ccc, LLL d") to `session-window.ts` and point `nextSessionWhen` (`next-session-copy.ts:46`) at it | Inline `toFormat` strings in new code |
| Plurals | `countOf(n, noun)` (`types/general.ts:101`) | Hand-written "1 topic / n topics" branches |
| Topic counts | Export `topicCountText`, `NO_TOPICS_YET` and `liveTopicsText` from `week-grid/card.ts` | A second "No topics yet" string |
| "New since viewed" | `isTopicNew`, and `resolveLastViewedAnchor(session.viewer_last_viewed_at)`. `viewedAnchorOf` is that one call | A new anchor type |
| Readiness | `preparationOf` replaces the private `isReady` and the input of `footerOf` (`card.ts:153-161`) | A rule kept next to `isReady` |
| Due-tab set, overdue | `actionsDueAt`, `previousSessionOf`, `isOverdue`, `OVERDUE_META_CLASS` | A third "previous session" helper |
| People | `otherParticipantInSession`, `participantName`, `initialsOf`, `getSessionParticipantInfo(...).canSchedule` for `canDeleteAny` (the session page passes `can_schedule_sessions`, `coaching-session-panel.tsx:1163`) | `getInitials` or `nameInitials` in new code |
| Card shell, loading, label | Move `NextSessionShell`, `ShellTone` and `PlaceholderBar` out of `next-session-card.tsx` into `dashboard/briefing-card.tsx`; `NextSessionLabel` becomes `BriefingCardLabel({ text })` | Copied card classes or placeholder bars |
| Row buttons | `ROW_BASE` and `RowChevron` from `open-session/session-row.tsx`. The pure row type is `TaskSessionRow`, because `SessionRow` is taken | A new row base class or chevron |
| Disc | `CheckDisc` gains size 44 | A new disc component |
| Errors | `CardError` for load failures; `toast.error(message, { id, action })` (`lib/toast.tsx`) for failed saves, with the session page's wording | A banner or a new error surface |
| Status field | `ActionStatusControl` (already `StatusMenu` around `StatusGlyph` and `StatusPill`) | A recomposed status trigger |
| Optimistic status | Generalize `useOptimisticStatus` (`components/ui/actions/use-optimistic-status.ts`) from `AssignedActionWithContext` to anything with an `Action`; the Actions page keeps working | A second "override until the server agrees" mechanism |
| Keep data while reloading | SWR already keeps a list's data while the same key revalidates or errors. `KEEP_WHILE_LOADING` lives in `lib/api/swr-options.ts` for `useLastSession`; per-entity hooks don't take it (a new key is a different entity) | Options params with no caller |
| Grouped actions | `relationshipActionsUrl`, `transformActionWithAssignees`, `BatchRelationshipActionsResponse`, `useForgetActionsOnOrganizationChange`. A new `useBatchRelationshipActionsGrouped` sits beside `useBatchRelationshipActions`, and both share one fetch | A new URL builder or wire type |
| Previous sessions | `useNearestEachCoachingSessions`, `nearestEachQuery`, `utcInstant`, `useViewerRelationshipIds` (as `useLastSession`) | A new history endpoint or hook |
| Refresh | `useRefreshCoachingSessions`, `useActionMutation`, `useCoachingSessionTopicMutation` | New revalidation helpers |
| Settle | `usePrevious` for old against new rows; `prefersReducedMotion()` (`lib/utils/motion.ts`); the exit-timer pattern of `action-section-content.tsx:237-285` | A reduced-motion hook |
| Dialog store, provider, host | Copy `new-session-dialog-store.ts`: `open: Option<{ id; request }>`, a counter id, `close(id)`, devtools, a factory and a provider whose hook throws outside it. Request kinds are string literals, as in `NewSessionRequest` | A generic store factory (none exists; don't start one here) |
| Model, hook, view | The add-member split: a pure model file with enums, `railOf`, `stepTitle`; a hook returning a flat model with `lead`, `position`, `onPrev`, `onNext`; a view that spreads it into `StepDialog` | |
| Breakpoint | `useMediaQuery(MODAL_DESKTOP_QUERY)` | `useIsMobile` |
| Kinds | Enum-tagged unions, as `ActionsDueSummary` (`{ kind: Enum.X }`, snake_case values) | |

### Files

| File | Holds |
|---|---|
| `src/lib/briefing-window.ts` (new) | Every day-boundary rule in one place: `lookaheadEnd(now, tz)` (2b); `TaskWindow` and `windowRange(window, now, tz)` (2d) |
| `src/lib/hooks/use-briefing-sessions.ts` (new) | This week's and next week's `useWeekSessions`, with the Sunday rule for loading and error, and `refresh`. `useNextSession` moves onto it |
| `src/lib/session-readiness.ts` (new) | `enum PreparationKind { Set, Review, Ready }`; `Preparation = { kind: Set } \| { kind: Review; newCount } \| { kind: Ready }`; `preparationOf(session, viewerId)`; `viewedAnchorOf(session)` |
| `src/lib/your-tasks.ts` (new) | The pure rules, below |
| `src/lib/your-tasks-copy.ts` (new) | Headline, row summary, time text, rail and pane copy |
| `src/lib/api/relationship-actions.ts` (changed) | `useBatchRelationshipActionsGrouped(orgId, params, options)` returns `Map<Id, Action[]>`. One shared fetch keeps the grouping, and the existing hook flattens its result |
| `src/lib/hooks/use-your-tasks.ts` (new) | `useYourTasks()`: both windows from one computation, with the load state and `refresh` |
| `src/lib/your-tasks-dialog-model.ts` (new) | Pure: steps, groups, position, lead and done per step, next step after a confirm |
| `src/lib/hooks/use-your-tasks-dialog.ts` (new) | Snapshot at open, current step, the save queue, error toasts, advance timer |
| `src/lib/stores/your-tasks-dialog-store.ts` + provider (new) | App-level, beside `NewSessionDialogStoreProvider` in `providers.tsx`: `openWindow`, `openSession`, `close(id)` |
| `src/components/ui/dashboard/your-tasks-card.tsx` (+ `-empty.tsx`, `-session-row.tsx`) | The card, its states, the settle |
| `src/components/ui/dashboard/your-tasks-dialog.tsx` (+ `-host.tsx`, `-prepare-step.tsx`, `-action-step.tsx`) | The view and the two bodies. The host is app-level, beside `NewSessionDialogHost` |

### Pure rules (`src/lib/your-tasks.ts`)

`TaskWindow` and `windowRange` live in `briefing-window.ts` beside `lookaheadEnd`. `your-tasks.ts` holds task rules only.

```ts
export enum TaskKind { Prepare = "prepare", ActionDue = "action_due" }

export type Task =
  | { kind: TaskKind.Prepare; id: string; session: EnrichedCoachingSession; preparation: SetOrReview }
  | { kind: TaskKind.ActionDue; id: string; session: EnrichedCoachingSession; action: Action };

windowSessions(sessions, window, now, tz): EnrichedCoachingSession[]   // inside the window, not started, by start
claimActions(sessions, actionsByRelationship, history, viewerId, tz): Map<Id, Action[]>
tasksFor(sessions, claims, viewerId): Task[]                           // ordered
tasksByWindow(input): Record<TaskWindow, Task[]>                       // claims over today ∪ week, then sliced
sessionRows(tasks, sessions, viewerId, now, tz): TaskSessionRow[]
isActionDueAt(action, session, history, viewerId, tz): boolean         // the live "still a task" test
```

- **Window.** Today runs from now to the end of today. This week runs from the start of tomorrow to `lookaheadEnd`, so on Sunday it holds Monday only.
- **Window session.** A session the viewer is in (from `useBriefingSessions`, current organization) that starts inside the window and has not started.
- **Prepare.** One task per window session whose `preparationOf` is not Ready. Review counts the other person's topics that `isTopicNew` with the anchor from `viewer_last_viewed_at` (None means never viewed).
- **Action due.** For each session in today ∪ week, run `actionsDueAt(relationshipActions, history, session.id, tz)` with no sticky ids. Every action in that Due set is a task, whatever its status or assignee. It counts on the cards until the viewer reviews it (`isReviewed`).
  - When several sessions claim the same action, the earliest keeps it. This is computed across both windows at once, so an action shows on one card only.
- **Order.** Sessions by start. Within one session: Prepare first, then actions by `due_by` ascending, ties by `created_at`.
- **Ids.** `prepare:{sessionId}` and `action:{actionId}`.
- **Rows.** One per window session with a task. Summary parts:
  - topics: "No topics yet", "Review {n} new topics" or "Review 1 new topic", "Topics ready";
  - actions: "Review {n} actions due" or "Review 1 action due", amber only when an open action is overdue (`isOverdue`) or due today. A completed action awaiting review never is.
  - after new topics, one verb: "Review 2 new topics and 2 actions due". Other pairs keep " · ".
  - at every width the summary wraps between parts and never truncates.
- **Headline.** N is the number of tasks. S is the number of window sessions, Ready ones included. Wording follows the README table.

Every switch on `PreparationKind`, `TaskKind`, `TaskWindow` and the lead states is exhaustive, with the `never` default.

### Data: no hook per session, no request per session

| Need | Source | Requests |
|---|---|---|
| Window sessions: topics, `viewer_last_viewed_at`, participants | `useBriefingSessions()` (`/users/{me}/coaching_sessions`, include `relationship,series,topics,goal`) | None new. Shared with the next session card, the goals card and the week panel |
| Each window relationship's Due-tab actions | `useUserActionsByRelationship`: `GET /users/{me}/actions?scope=sessions&coaching_relationship_id`, the Due tab's request, per window relationship under one SWR key, grouped by relationship | 1 per window relationship. The key's URL is the user actions endpoint, so every mutation and action event refreshes it |
| Previous session for each window session | `useNearestEachCoachingSessions(nearestEachQuery(me, windowRelationshipIds, now.startOf("hour")))`, merged with the briefing sessions. Same pattern as `use-last-session.ts:29-32` | 1 per 50 relationships |
| "From" session date (dialog) | `useCoachingSession(action.coaching_session_id)` in the Action step body | 1 per step shown |
| Goal title (dialog) | `useGoal(goalId)` in the Action step body | 1 per step shown |
| Topics (dialog) | `useCoachingSessionTopicList(sessionId)` in the Prepare step body | Shared with the session page |
| A session dialog's relationship sessions, for its claims | `useCoachingSessionList(relId, now − 5y, now + 1y)`, the Actions panel's window, so the cache is shared and the session before now is included. A target more than a year out may miss sessions between | 1, shared with the Actions panel |

- The actions list is already grouped by relationship, so `actionsDueAt` gets one relationship's actions with no session-date bound.
- This departs from the README's pointer to `useAllActionsWithContext`. That hook flattens the batch response and joins a ±1-year session list, so it would cost a second large request and lose the grouping.
- The cards read the Due tab's own request, so the sets match by construction. The parity integration test checks it over one MSW fixture.
- **Why the previous session is always found.** The previous session of any window session is one of two things:
  - a session in the briefing list (the whole current week, plus next week on Sunday);
  - the relationship's last session before now, from `/nearest`.
  - If the true predecessor started before this week, no session in that relationship falls between it and now. So `/nearest`'s "last before now" is that predecessor.
- `useNearestEachCoachingSessions` has no `refresh`. Its key carries `now.startOf("hour")`, and a newly finished session moves it.
- All three fetches wait until the organization and viewer are known, as `useWeekSessions` does.
- **Real backend check:** `scope=sessions` must return each relationship's Due-tab actions whether the viewer coaches or is coached there.

Freshness:

- Topic changes, a topics step's Mark reviewed and dialog close call `useBriefingSessions().refresh`. `markViewed` revalidates nothing.
- `topics_changed` server events already refresh `/coaching_sessions` lists.
- Action changes go through `useActionMutation`, which refreshes every `/actions` key.

### `viewer_last_viewed_at`

- `EnrichedCoachingSession.viewer_last_viewed_at: Option<DateTime>`, parsed in `transformCoachingSession`.
- Backend:
  - the field is `rs:entity_api/src/coaching_session.rs:1192`;
  - it is always serialized, as null when never viewed;
  - it is per caller (`batch_load_views` filters on the viewer);
  - `GET /users/{id}/coaching_sessions` (`web/src/controller/user/coaching_session_controller.rs:57`) returns it whatever the includes;
  - a test asserts it (`coaching_session_controller_tests.rs:209`).

## StepDialog (PR 1)

The rail type becomes a tagged union, so existing callers change only their call shape and the new options never widen `StepRailItem`:

```ts
export enum StepRailKind { Flat = "flat", Grouped = "grouped" }
export type StepRail =
  | { kind: StepRailKind.Flat; steps: StepRailItem[] }
  | { kind: StepRailKind.Grouped; groups: StepRailGroup[]; onSelect: (stepId: string) => void };
export interface StepRailGroup { id: string; person: { userId: Id; initials: string }; label: string; steps: StepRailItem[] }
```

- Existing callers pass `rail={flatRail(model.rail)}`. That is a mechanical change in five files with no change in behavior.
- Grouped rows show `value`, on one truncated line. `label` is unused there.

| # | Change | API | Applies to |
|---|---|---|---|
| 1 | Selectable rows | Grouped rails only. Each row's content is a `<button>`. `aria-current="step"` sits on the grouped row's `button`, and on the `li` for flat rows | Your tasks |
| 2 | Scrolling rail | The list wrapper gets `min-h-0 flex-1 overflow-y-auto` with `-mx-3 px-1`. That keeps today's `-mx-2` row geometry and leaves room for focus rings. The current row scrolls into view (`block: "nearest"`) when the step changes | All (short rails look the same) |
| 3 | Group headers | One `ol` per group, `aria-labelledby` its header: `PersonAvatar` 20 and `text-xs font-semibold`, `pt-3 pb-1`. Rows indented 28px | Your tasks |
| 4 | Phone stepper footer | `mobileFooter?: MobileFooterLayout` (`Next`, `Stepper`), optional and defaulting to `Next`. No existing caller passes it. Stepper is the previous arrow, then the confirm or hint at full width, then the next arrow. "Previous step" stays a direct child of the footer | Your tasks |
| 5 | Empty circle | A 16px `span` with a 1.5px `border-status-idle` ring, `mt-0.5`, `aria-hidden`, in the `CheckDisc` slot | Every stepped dialog |
| 6 | Heading focus | `focusKey?: string`, a plain optional string. When it changes after open, the `h2` (`tabIndex={-1}`, `outline-none`) takes focus. It is keyed on the step id, not the title, which can change live | Your tasks |
| 7 | Close last | `closeLast: boolean`. The desktop Close renders after the footer in the DOM, so it still sits at the same absolute position | Your tasks |

`step-dialog.test.tsx:78-85` asserts that an unfinished row has no `svg`. The circle is a `span`, so that stays true, and the test gains a positive check.

### Proving the four existing dialogs change only by the circle

1. **DOM diff.** An overseer check, not committed, run after 1a, after 1b and 1c, and at PR head.
   - A scratch Vitest file renders New session, Add member, Add relationship, Change relationship and series detail (Single). Each is rendered mid-flow, at desktop and at phone width, with fixed fixtures.
   - It normalizes Radix and `useId` ids, then diffs `main` against the branch.
   - Allowed differences: the list wrapper's classes, and one circle `span` per unfinished row. Series detail and the phone renders must not differ at all.
2. **Geometry.** A scratch Playwright run on `main` and on the branch, also not committed. For the four dialogs at 1440×900, it records each rail row's bounding box and whether any rail value is clamped (`scrollHeight > clientHeight`).
   - Rows must keep their boxes.
   - Any value that clamps only on the branch goes into the PR and the manual plan.
3. **Existing suites pass untouched**, apart from the five call-shape edits and the strengthened `svg` assertion. That covers the new-session `railRow` helpers, the `person()` regex (rows stay `li`s without buttons on flat rails), the series `listitem` counts, and `new-session-dialog-layout.spec.ts`.
4. **One new assertion per dialog test file:** the circle on unfinished rows, the check on done rows.

### Docs in PR 1

- `docs/design-system.md`:
  - Stepped modal: every row has a mark, groups, selectable rows, scrolling.
  - Full-screen step view: the stepper footer.
- `.claude/style-guide.md`, the Stepped modal bullet:
  - one line for the circle;
  - one line on groups and selectable rows: for a list of independent tasks, not a sequence.
- `docs/test-plans/new_session_dialog_manual_testing.md`: A1, A7, A8 and B4 describe the circle. A8 gains long When, Resolve and name values.
- `docs/test-plans/design_system_manual_testing.md`: a new Stepped modal part. It covers the circle in light and dark, the circle becoming a check, and no text shift on completion.

## The card (PR 2)

- **Shell.** `Card`, `flex min-h-[420px] flex-col p-[22px]`, no hero wash.
- **Loading.** Mirrors the body: label, two headline bars, three row placeholders, a button bar. Static `bg-fill` bars.
- **Error.** `CardError` "Couldn't load your tasks", with Try again and `shadow-none`.
- **Controls.** Rows, "+{n} more" and the pill are buttons that call `onOpen(start: Option<taskId>)`. The card has no knowledge of the store; the container wires it.
- **Nothing due.** A 44px Positive disc and the copy for the window and S.
- **Settle.**
  - The card keeps its rows as they were while the dialog is open.
  - At any other time, and again when the dialog closes, it compares old and new rows.
  - A session whose tasks are all done (not one that started) settles for 1.4s: `bg-positive-wash`, a check disc in place of the avatar, the name in `text-positive`, "Ready", and "Done" at the right.
  - It then collapses over 0.32s. With reduced motion it is removed at once.
  - This also catches changes from server events and from the Prepare-pill dialog.
- **Clock.** `useNow(30_000)`. A session that starts leaves the card.

### Briefing panel and the goals card

| Width | Grid |
|---|---|
| `xl` and up | `xl:grid-cols-4`, 16px gap, in the order next session, goals, today, this week. About 300px per card at full width |
| `md` to `xl` | `md:grid-cols-2`: next session and goals on top, today and this week below |
| Below `md` | One column, same order |

The goals card uses the `Standard` tone, as the task cards do, so it carries the same card shadow. Its error state stays `Plain`, like theirs.

The goals card's header is `flex justify-between gap-4 p-6`. It holds a `shrink-0` health signal and a label with no `min-w-0` (`goals-overview-card.tsx:250-285`). At about 250px of inner width, "{Name}'s active goals" and the badge collide. Expected fixes:

- `min-w-0` and a two-line clamp on the label;
- the badge wraps under the label below 320px;
- the card's padding matches the 22px of the other cards;
- check the goal rows' progress ring and text at 300px.

Phase 2g measures it at 1440, 1100 (two by two), 760 and 360. The manual plan records each width.

## The dialog (PR 3)

### Request, store and host

- **Requests.** `YourTasksRequest = { kind: "window"; window; start: Option<string> } | { kind: "session"; session: EnrichedCoachingSession }`. It mirrors `NewSessionRequest`.
- **Store and host.** Both are app-level, beside the New session ones.
- **Closing on leave.** The host closes the request when the dashboard unmounts, so a stale dialog never reopens. Body links open in a new tab and leave the dialog open (Jim, Dec 9).

### Step lifecycle: a state machine (Jim, Dec 8)

Readiness stays a pure function of server data (`preparationOf`). It isn't held as client state, because the other person, server events and other tabs all change it. Each **dialog step**, on the other hand, has a lifecycle driven by events. That lifecycle is an explicit state machine in `your-tasks-dialog-model.ts`, so its rules live in its structure:

```ts
export enum StepStateKind { Open = "open", Saving = "saving", Done = "done", Failed = "failed", Gone = "gone" }
export type StepState =
  | { kind: StepStateKind.Open }
  | { kind: StepStateKind.Saving; change: PendingChange }        // optimistic: shown as done
  | { kind: StepStateKind.Done }                                // 3p; DoneReason removed with the hints
  | { kind: StepStateKind.Failed; change: PendingChange }        // rolled back; Try again re-sends `change`
  | { kind: StepStateKind.Gone };

export enum StepEventKind { Confirm = "confirm", BodyChange = "body_change", Saved = "saved", SaveFailed = "save_failed", Retry = "retry", Live = "live" }
export function stepTransition(state: StepState, event: StepEvent): StepState
```

- **`Live`** carries what the server says now, from `isActionDueAt` / `preparationOf` and whether the entity still exists. It is the only way the server moves a step.
- A step reaches `Done` only from `Saving` once the live data agrees, or from a `Live` event that the rules allow:
  - **Prepare:** never from a live topic change (Q5). Readiness at open is decided when the snapshot is taken.
  - **Action (3m):** live data showing the action reviewed moves an open step to `Done`; live data showing it changed since the review reopens a done step. Status plays no part.
- **`Saving` holds the optimistic state** until the live data agrees, so a step can't flicker back while `/actions` revalidates. Once the write is acknowledged and the list shows the change but no review, the step settles `Open`: the change saved, the review didn't. `Saving` carries the action's version at save start; an acknowledged body write settles, and releases its queued change, only once the live action reads a newer version (a 30s clock rebuild of the same data never does), even if it disagrees (someone else's edit), with no toast. The queued PUT is built from that newer action.
- **`PendingChange`** records the topics step's Mark reviewed half that failed (topic add, or mark viewed). `Retry` resumes there, so the topic is never added twice.
- **`Gone`** is reached from a `Live` event saying the entity no longer exists, and it is final.
- A session starting changes nothing (Q8).
- Every transition the machine doesn't allow returns the state unchanged. A transition-table test lists every state × event pair.
- **The lead, the done mark, "remaining" and the next-step search are all read from `StepState`.** No other done flag exists.

### Steps and done

- **Snapshot.** At open, the dialog freezes each step's id, kind, session id and (for actions) the action id. Everything shown is read live.
- **Live data.** SWR keeps each list's data while its key revalidates or errors, so steps don't flip to done mid-load. A list that has never loaded counts as unknown, never as done.
- **Done**, per step, from live entities:
  - **Prepare.** Mark reviewed succeeded on it in this dialog, or `preparationOf(liveSession)` was already Ready at open and still is (Q5).
  - **Action (3m).** The viewer has reviewed the live action (`isReviewed`), through Mark reviewed or any change in the step. An open step whose action leaves the session's Due set is Gone; a reviewed one stays done.
  - **Gone.** The session or the action no longer exists. The step counts as done, and its body reads "This no longer needs you." in Muted. Its lead is empty.
  - A session that starts while the dialog is open changes nothing: its steps keep working and still count as remaining (Q8).

### Rail and pane

- **Rail.**
  - Title "Your tasks".
  - Header line "Today · {n} remaining", "This week · …" or "· All done", with `aria-live="polite"`.
  - Group headers read "{first} · {time}".
  - Prepare rows read "Add topics", "Review {n} topics" or "Review 1 topic". Action rows show the action's body.
- **Pane.**
  - `stepTitle` and `stepSubline` per the README.
  - An action body is clamped to three lines through StepDialog's `titleClamp`.

### Lead

| State | Lead |
|---|---|
| Prepare, no topics | Confirm "Mark reviewed", disabled unless the add field holds text (Q6; 3p, was "Mark prepared") |
| Prepare, has topics | Confirm "Mark reviewed" (3p) |
| Action, not reviewed | Confirm "Mark reviewed" (3m; was "Mark completed") |
| Any step done, saving or gone | Empty (3p; was the hints "Prepared.", "Reviewed." and "This no longer needs you.") |
| Every step done or gone (none `Saving`) | Confirm "Close", shown only after the advance delay so a double click can't close |

### Saving

- **One save at a time.** Steps are queued, one at a time.
- **Mark reviewed on a topics step** is a two-step save:
  1. Add the field text, if any. On success the draft clears.
  2. Call `markViewed`, then refresh.
  - The step shows done as soon as step 1 succeeds, or at once when there is no text. The confirm shows `pending` only if step 1 is still running after 300ms.
  - Try again resumes at the step that failed, so a topic that was already added is never added twice.
- **Mark reviewed (3m; replaces Mark completed).** `Saving`, then `ActionReviewApi.markReviewed` and a refresh of the action lists. It is acknowledged only after that refresh. The step stays `Saving` (shown done) until then; if the refreshed action still reads unreviewed, it settles `Open` with the "Couldn't mark this reviewed" toast and Try again.
- **Advance.** A confirm arms the advance; only once its save succeeds does the dialog wait 600ms and move to the next step that isn't done (Q7), so a slow or failed save never moves the user or drops their draft. With reduced motion it moves at once. A failed save, navigating by hand, a new confirm, close or unmount cancels it.
- **After close.** A save that fails after the dialog unmounts shows its error toast without Try again, and closing strips Try again from a toast the dialog owns.
- **Body changes:**
  - status, due date, topic add, edit, remove and reorder use the same optimistic path and the same error toast;
  - a change made while the step is `Saving` is queued (latest wins) and sent once the current save settles or fails, so PUTs never overlap; the controls show the latest chosen value;
  - while a topic add is in flight, Mark reviewed is disabled, and Add is disabled while the topics step is `Saving`; the hook clears the add text on success only if it is still that step's unchanged text;
  - they never advance.
- **Errors** (a toast, not the drawn banner):
  - `toast.error(message, { id: YOUR_TASKS_SAVE_TOAST, action: { label: "Try again", onClick: retry } })`.
  - Messages: "Couldn't update the action", "Couldn't mark this reviewed", "Couldn't add the topic", "Couldn't update the topic". These match the session page's wording.
  - The fixed id keeps one toast at a time. The hook tracks which step owns it, and only that step's success dismisses it.
  - Try again repeats the change. A failed add keeps its text in the field. A Try again with nothing left to retry just dismisses the toast.

### Prepare body

`TopicSectionContent` gains opt-in props. The session page passes none of them and doesn't change.

| Prop | Why |
|---|---|
| `lifecycle: boolean` (default true via a props default; the session page is unchanged) | Hides `TopicStatusControls` |
| `emptyText: Option<string>` | "No topics yet. Add what you want to cover with {first}." |
| `draft: Option<{ value: string; onChange }>` | The hook owns the add text: Mark reviewed reads it, and a step change drops it |
| `onCreate` returns `ResultAsync<void, ApiError>` when the caller wants it | The field clears only on success. A wrapper keeps the session page's `void` callback working |
| `rowClassName: Option<string>` | `min-h-12` on phones |

- Insert to notes is already opt-in, and the dialog doesn't pass it.
- `canDeleteAny` is `getSessionParticipantInfo(...).canSchedule`, the same right the session page uses.
- Author names come from the participants. `viewedAnchor` comes from `viewedAnchorOf(session)`.
- Below the list sits a tertiary "Open session" link that opens in a new tab, marked as in `schedule-summary.tsx`.
- Loading shows three placeholder rows; a failure shows `CardError` with Try again.

### Action due body

A `rounded-xl border bg-card` field card with hairline rows and an 84px label column:

- **Status:** `ActionStatusControl`, then "since {MMM d}" (`shortDate(status_changed_at)`).
- **Due:** the action card's `DueDatePicker` pill (`variant="button"`), shown in every state. After it, amber "{n} days overdue" when overdue or "Today" when due today; nothing otherwise or when the step is done.
- **With:** `PersonAvatar` and the full name.
- **Goal:** the goal's title, linking to the goal in a new tab (from `useGoal`). The row is left out when the action has no goal.
- **From:** "Session on {MMM d}", from `useCoachingSession`, linking to `?panel=actions` in a new tab.

### Phone

- The `Stepper` footer, and the top bar "Your tasks · {k} of {n}".
- The rail header line shows above the heading.
- Topic rows and field rows are at least 48px.

## Prepare pill (PR 4)

- `CardFooterPill` for Prepare becomes a `<button>` with the same classes and arrow when the session hasn't started. It calls `openSession(view.session)`.
- A session that has started keeps the `Link`. Ready follows the same choice, in its positive tone (4c).
- The one-step dialog:
  - title "Prepare";
  - `railHeader` is `PersonHeader` with "{EEE, MMM d} · {time}";
  - one flat row;
  - "1 of 1", with both arrows disabled.
- The step comes from `preparationOf` alone. It has no action steps and no window.
- The session is read live by id, so it works in any week (D8).
- Refresh uses `useRefreshCoachingSessions()`, so the week grid the pill came from updates too.
- Its actions come from the cards' Due-tab lists. The cards load only relationships with a session today or this week, so when the pill's relationship isn't loaded the dialog fetches it alone with `useUserActionsByRelationship` and merges it in. It never refetches one the cards hold.
- A pill click opens the dialog at once: title "Prepare", placeholder bars for the person header and the body, an empty lead and no position, no spinner. The same `StepDialog` swaps to the real step when the data lands, and Escape and Close work meanwhile. Window requests open from loaded cards, so they keep no shell.
- `week-grid.md` D2 and D3 are updated.

## Phases

One phase is one commit. A fresh implementer builds each phase, and the overseer reviews it before the next. Jim approves each phase. A phase that depends on the backend is checked against the running backend before its commit.

| # | Phase | PR | Status |
|---|---|---|---|
| 1a | Empty circle; scrolling rail with current-row scroll; consumer assertions. Overseer DOM diff and geometry check | 1 | done `ae51fefd`, approved |
| 1b | `StepRail` tagged union with the call-shape edits; grouped rails: headers and selectable rows | 1 | done `668f536b`, approved |
| 1c | Stepper footer; `closeLast`; `focusKey`; `titleClamp`; grouped-row focus style and hidden header avatar | 1 | done `1ebaf2ff`, approved |
| 1d | Docs: design system, style guide, the two manual plans. Overseer DOM diff at PR head | 1 | done `1e6c4319`, approved |
| 1e | `/code-review high` fixes: Enter on the focused heading, done state for screen readers, `aria-current` on the row button, no focus steal from a field, empty groups, one scroll target | 1 | done `c5c56726`, pushed |
| 2a | Manual plan `your_tasks_manual_testing.md` and its README row, written before the UI and frozen | 2 | done `7e9aec0f` + `78d5165d`, approved |
| 2b | `briefing-window.ts`, `useBriefingSessions` (memoized), `useNextSession` onto it; `KEEP_WHILE_LOADING` shared; `briefing-card.tsx` extracted from the next session card. No visible change | 2 | done `c090273f` + design-review fixes `932b7116`, approved |
| 2c | `viewer_last_viewed_at`; `session-readiness.ts`; week grid pills onto it. Visible: unseen topics show Prepare. Real backend check | 2 | done `0fd66e1a` + `b3d03b48` + `c9e21207`, approved |
| 2d | Pure rules: `TaskWindow` and `windowRange` in `briefing-window.ts`; `your-tasks.ts` (tasks, claims, order, rows, headline inputs); `your-tasks-copy.ts`. Frozen tests | 2 | done `1838efd9` + `8ddbc6ee`, approved |
| 2e | Data: the grouped actions hook, `useYourTasks`, the Due-tab parity integration test. Real backend check of `assignee={me}` done early (Dec 8): coach and coachee both get exactly their assigned actions, org-scoped | 2 | done `3fe3f810` + `7353e2ca` + `5180f197` (`useHasLoadedOnce`), approved |
| 2f | Card, its states and the settle, with the two motion tokens. `onOpen` is a prop | 2 | done `6c13ffdc` + `dc3836c7`, approved (visual check with 2g) |
| 2g | Four-column panel; the goals card adopts `BriefingCard` (Plain) and `PlaceholderBar`, then its narrow-width fixes | 2 | done `50b02693` + `3db452a5` + `6482760b` + phone row `40e8fcea` + live-pass fixes `ba64f261`, approved |
| 3a | `TopicSectionContent` and `DueDatePicker` opt-in props. Re-check whether `useOptimisticStatus` still needs generalizing now that `StepState.Saving` holds the optimistic state; prefer the state machine over a second override mechanism | 3 | done `2e22b2a0` + `ae3a0a7f`, approved |
| 3b | Store and provider; the pure step state machine (`snapshotSteps`, `initialState`, `liveFacts`, `stepTransition`) with a transition-table test. Frozen tests | 3 | done `d3ca1d9d` + `f3df150b`, approved |
| 3c | Pure view model: rail groups, position, remaining, lead and hint by state, next step after a confirm (Q7), pane title and subline, dialog copy. Frozen tests | 3 | done `0d28d9c0` + `450f3d5e`, approved |
| 3d | Dialog hook: snapshot at open, feeding events into `stepTransition` (clicks, save results, live data), toasts, the 600ms advance | 3 | done `a14028ec` + `6c92d901` + `5a9173e7`, approved |
| 3e | View, both step bodies, host, card wiring, phone | 3 | done `b3df4c77` + `ff00b385` + integration test, approved |
| 3f | Mocked e2e `your-tasks.spec.ts` (cards and dialog) | 3 | done, 13 passed / 1 skipped (phone-only on chromium); found the toast-closes-dialog bug fixed in #604 `b382c012`, approved |
| 3k | Assigned to in the Action due card, Reassigned done reason with the own-write overlay, status duration, picker phone rows | 3 | done, approved |
| 3l | A session request's dialog lists that session's actions due after Prepare; claim logic shared with `tasksByWindow`. PR 4 part done: pill e2e, pill docs, one-step assertions | 3 | done |
| 3m | Action steps become a review: Due-tab set, "Mark reviewed", "Reviewed.", the Changed pill (rail dot waits on PR 1's `notice`); Reassigned and the own-write overlay removed; the Due-tab lists' SWR data made a plain object so refetches apply. Live verification waits on the ActionReviews backend | 3 | |
| 3p | One verb: "Mark reviewed" on every step, "Mark prepared" removed. No done hints: a done, saving or gone step has an empty lead, `DoneReason` and `doneHint` removed. A gone step's line moves into the body. The session-scope flat rail passes `onSelect`. The phone title mark ("Done" / "Not done") | 3 | |
| 4a | Prepare pill opens the one-step dialog; its e2e cases; updates to the week grid plan and test plan | 4 | done, approved; live-checked on :3007 |
| 4c | Ready pill on an upcoming session opens the same one-step dialog; unit and e2e cases; plan and test plan updates | 4 | done, approved |
| — | Overseer: run the manual plan against the real backend, take light, dark and phone screenshots, open draft PRs | all | |

Baseline on main `c9e5e3d` (Node 24): tsc clean, lint 0 errors / 30 warnings, unit tests 354 files / 3613 tests.

PRs stack: 2 on 1, 3 on 2, 4 on 3. PRs 2 and 3 merge together, because cards without the dialog would have dead controls (as with the week grid's D13). Every PR opens as a draft.

## Tests

| Level | Covers |
|---|---|
| Unit: `step-dialog*.test.tsx` | Each change. Headers are not steps (position is the caller's). Current row scrolls into view. Focus moves on a `focusKey` change and not on a title change. Close renders last only with `closeLast`. Circle is `aria-hidden` |
| Unit: the four dialog test files | Circle on unfinished rows, check on done rows |
| Unit: `session-readiness.test.ts` | Set; Review never viewed; Review viewed before and after; only the viewer's own topics; Ready |
| Unit: `briefing-window.test.ts` | A weekday and Sunday; a zone other than the machine's; a DST week |
| Unit: `your-tasks.test.ts` | Each Prepare state; a started session; the week window on a weekday and on Sunday; every Due-set action a task whatever its status or assignee; reviewed actions counted out; one action claimed by a today session and a week session (one card only); an action with no window session; ordering; the day boundary in a zone other than the browser's |
| Unit: `your-tasks-copy.test.ts` | Every headline row for both windows; each summary part; the amber rule |
| Unit: `week-grid/card.test.ts` | Pills under the shared rule, including unseen topics showing Prepare |
| Integration | `useYourTasks` action tasks equal `usePanelActions`'s Due set. Fixture: two relationships; an action from another organization; an undated action; an action assigned to both people; sessions on the same day; an old source session |
| Component: card | The headline table; more than three sessions; each control's `onOpen` argument; loading and error; settle with and without reduced motion; settle from a server event |
| Unit: dialog model | `stepTransition` transition table: every state × event, the disallowed ones unchanged; fixed step list; grouping; lead by state; next after a confirm across a group and wrapping; all done; gone; a started session's steps unchanged |
| Hook: dialog | Override held until the live data agrees; rollback and error toast; Try again resumes a topics step's Mark reviewed at the failed step; the 600ms advance and its cancel cases (fake timers); draft dropped on step change; Close lead only after the delay |
| Component: dialog and bodies | Prepare body has no lifecycle controls; Action rows and links; date pill shown when done; phone footer; Tab order with `closeLast` |
| E2E (mocked, `page.route`, fixed clock) | Briefing grid at 1440, 1100, 760 and 360 with the goals card; card → dialog → Mark reviewed → row settles; a completed action open until reviewed; a status change reviews without advancing; the Changed pill; 500 then Try again. PR 4: the Prepare pill opens the one-step dialog; a started session's pill opens the session page |
| Manual | `docs/test-plans/your_tasks_manual_testing.md` against the real backend |

E2E runs in Docker on Chromium and Mobile Chrome, one spec at a time: `npm run test:e2e:docker -- your-tasks --project=chromium --project="Mobile Chrome"`.

## Follow-ups

- `TopicSectionContent`'s add button is 36px tall, under the 44px phone tap target, on the session page and in the dialog.

- The session panel's topic reorder can move onto `useCoachingSessionTopicWrites().reorder`, removing its own copy of the optimistic reorder.

- Whether heading focus on step change and Close-last tab order should later apply to every stepped dialog.
- `GoalsOverviewCard` moves into `dashboard/briefing/` once the briefing has four cards.
