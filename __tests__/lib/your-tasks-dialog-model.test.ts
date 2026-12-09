import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type DateTime, Settings } from "ts-luxon";
import { type StepDialogLead, StepRailKind } from "@/components/ui/step-dialog";
import { TaskWindow } from "@/lib/briefing-window";
import { PreparationKind } from "@/lib/session-readiness";
import { toSessionDate } from "@/lib/session-window";
import { type PrepareTask, type Task, type TaskInput, TaskKind, actionTaskId, prepareTaskId, tasksByWindow } from "@/lib/your-tasks";
import {
  RailHeaderKind,
  type StepView,
  adjacentStep,
  dialogTitle,
  leadFor,
  nextStepAfterConfirm,
  paneSubline,
  paneTitle,
  positionOf,
  railFor,
  railHeaderOf,
  sessionSnapshot,
  snapshotSteps,
  stepViews,
  withOwnWrites,
} from "@/lib/your-tasks-dialog-model";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import {
  ChangeKind,
  type DialogStep,
  DoneReason,
  type PendingChange,
  type StepEvent,
  StepEventKind,
  type StepState,
  StepStateKind,
  initialState,
  isStepDone,
  liveFacts,
  stepTransition,
} from "@/lib/your-tasks-dialog-state";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { ItemStatus } from "@/types/general";
import { type Option, None, Some } from "@/types/option";
import { CHICAGO, EHAB, NOW, OTHER, PRIYA, VIEWER, dueAction, local, personSession, topic } from "./your-tasks-fixtures";

const NEXT_WEEK = local("2026-08-26T09:00:00");
const READY = Some([topic("t0", { user_id: VIEWER })]);

const S1 = personSession("s1", "Priya", "Patel", "2026-08-19T14:00:00", { topics: READY });
const PREV = { ...S1, id: "prev", date: toSessionDate(local("2026-08-11T14:00:00")) };
const action = dueAction;

function input(sessions: EnrichedCoachingSession[], actions: Action[]): TaskInput {
  return {
    sessions,
    actionsByRelationship: new Map([[S1.coaching_relationship_id, actions]]),
    history: [PREV, ...sessions],
    viewerId: VIEWER,
    now: NOW,
    timezone: CHICAGO,
  };
}

const originalNow = Settings.now;
beforeEach(() => {
  Settings.now = () => NOW.toMillis();
});
afterEach(() => {
  Settings.now = originalNow;
});

const [PREPARE, ACTION] = snapshotSteps([
  { kind: TaskKind.Prepare, id: prepareTaskId("s1"), session: S1, preparation: { kind: PreparationKind.Set } },
  { kind: TaskKind.ActionDue, id: actionTaskId("a1"), session: S1, action: action() },
]);

const markPrepared = (text: Option<string> = None): PendingChange => ({ kind: ChangeKind.MarkPrepared, text });
const COMPLETE: PendingChange = { kind: ChangeKind.Status, status: ItemStatus.Completed };
const DUE_CHANGE: PendingChange = { kind: ChangeKind.DueDate, dueBy: NEXT_WEEK };
const assign = (assigneeIds: string[]): PendingChange => ({ kind: ChangeKind.Assignees, assigneeIds, viewerId: VIEWER });
const REASSIGN = assign([OTHER]);
const UNASSIGN_ALL = assign([]);
const RE_ADD = assign([OTHER, VIEWER]);

const saving = (change: PendingChange, acknowledged = false): StepState => ({ kind: StepStateKind.Saving, change, acknowledged });
const failed = (change: PendingChange): StepState => ({ kind: StepStateKind.Failed, change });
const done = (reason: Exclude<DoneReason, DoneReason.Moved | DoneReason.Reassigned>): StepState => ({
  kind: StepStateKind.Done,
  reason,
});
const reassigned = (assigneeIds: string[]): StepState => ({ kind: StepStateKind.Done, reason: DoneReason.Reassigned, assigneeIds });
const moved = (movedTo: DateTime): StepState => ({ kind: StepStateKind.Done, reason: DoneReason.Moved, movedTo });
const OPEN: StepState = { kind: StepStateKind.Open };
const GONE: StepState = { kind: StepStateKind.Gone };

type Facts = ReturnType<typeof liveFacts>;
const present = (live: Action, stillDue: boolean): Facts =>
  Some({ action: Some(live), stillDue, viewerAssigned: (live.assignee_ids ?? []).includes(VIEWER) });
const liveEvent = (facts: Facts): StepEvent => ({ kind: StepEventKind.Live, facts });

const EVENTS = {
  confirmText: { kind: StepEventKind.Confirm, pendingText: "Hiring plan" },
  confirmBlank: { kind: StepEventKind.Confirm, pendingText: "  " },
  bodyChange: { kind: StepEventKind.BodyChange, change: DUE_CHANGE },
  bodyReassign: { kind: StepEventKind.BodyChange, change: REASSIGN },
  bodyUnassignAll: { kind: StepEventKind.BodyChange, change: UNASSIGN_ALL },
  bodyReAdd: { kind: StepEventKind.BodyChange, change: RE_ADD },
  saved: { kind: StepEventKind.Saved },
  saveFailed: { kind: StepEventKind.SaveFailed },
  retry: { kind: StepEventKind.Retry },
  liveGone: liveEvent(None),
  livePrepare: liveEvent(Some({ action: None, stillDue: true, viewerAssigned: true })),
  liveStillDue: liveEvent(present(action(), true)),
  liveCompleted: liveEvent(present(action({ status: ItemStatus.Completed }), false)),
  liveReassigned: liveEvent(present(action({ assignee_ids: [OTHER] }), false)),
  liveUnassigned: liveEvent(present(action({ assignee_ids: [] }), false)),
  liveReAdded: liveEvent(present(action({ assignee_ids: [OTHER, VIEWER] }), true)),
} satisfies Record<string, StepEvent>;
type EventName = keyof typeof EVENTS;
const EVENT_NAMES = Object.keys(EVENTS) as EventName[];

const ADD_TOPIC = markPrepared(Some("Hiring plan"));
const MARK_VIEWED = markPrepared();

/** Listed rows only; every other state × event pair must return the same object. */
type Row = { states: Record<string, StepState>; listed: Record<string, Partial<Record<EventName, StepState>>> };

const PREPARE_TABLE: Row = {
  states: {
    open: OPEN,
    savingAddTopic: saving(ADD_TOPIC),
    savingMarkViewed: saving(MARK_VIEWED),
    done: done(DoneReason.Prepared),
    failed: failed(MARK_VIEWED),
    gone: GONE,
  },
  listed: {
    open: {
      confirmText: saving(ADD_TOPIC),
      confirmBlank: saving(MARK_VIEWED),
      liveGone: GONE,
    },
    savingAddTopic: { saved: saving(MARK_VIEWED), saveFailed: failed(ADD_TOPIC), liveGone: GONE },
    savingMarkViewed: { saved: done(DoneReason.Prepared), saveFailed: failed(MARK_VIEWED), liveGone: GONE },
    done: { liveGone: GONE },
    failed: {
      confirmText: saving(ADD_TOPIC),
      confirmBlank: saving(MARK_VIEWED),
      retry: saving(MARK_VIEWED),
      liveGone: GONE,
    },
    gone: {},
  },
};

const ACTION_TABLE: Row = {
  states: {
    open: OPEN,
    saving: saving(COMPLETE),
    savingAcknowledged: saving(COMPLETE, true),
    done: done(DoneReason.Completed),
    failed: failed(COMPLETE),
    gone: GONE,
    savingReassign: saving(REASSIGN),
    savingReassignAcknowledged: saving(REASSIGN, true),
    reassigned: reassigned([OTHER]),
    nobodyAssigned: reassigned([]),
    savingReAddAcknowledged: saving(RE_ADD, true),
    failedReassign: failed(REASSIGN),
  },
  listed: {
    open: {
      confirmText: saving(COMPLETE),
      confirmBlank: saving(COMPLETE),
      bodyChange: saving(DUE_CHANGE),
      bodyReassign: saving(REASSIGN),
      bodyUnassignAll: saving(UNASSIGN_ALL),
      bodyReAdd: saving(RE_ADD),
      liveGone: GONE,
      liveStillDue: OPEN,
      liveCompleted: done(DoneReason.Completed),
      liveReassigned: reassigned([OTHER]),
      liveUnassigned: reassigned([]),
    },
    saving: { saved: saving(COMPLETE, true), saveFailed: failed(COMPLETE), liveGone: GONE },
    savingAcknowledged: {
      saveFailed: failed(COMPLETE),
      liveGone: GONE,
      livePrepare: OPEN,
      liveCompleted: done(DoneReason.Completed),
    },
    done: {
      bodyChange: saving(DUE_CHANGE),
      bodyReassign: saving(REASSIGN),
      bodyUnassignAll: saving(UNASSIGN_ALL),
      bodyReAdd: saving(RE_ADD),
      liveGone: GONE,
      livePrepare: OPEN,
      liveStillDue: OPEN,
      liveCompleted: done(DoneReason.Completed),
      liveReassigned: reassigned([OTHER]),
      liveUnassigned: reassigned([]),
      liveReAdded: OPEN,
    },
    failed: {
      confirmText: saving(COMPLETE),
      confirmBlank: saving(COMPLETE),
      bodyChange: saving(DUE_CHANGE),
      bodyReassign: saving(REASSIGN),
      bodyUnassignAll: saving(UNASSIGN_ALL),
      bodyReAdd: saving(RE_ADD),
      retry: saving(COMPLETE),
      liveGone: GONE,
    },
    gone: {},
    savingReassign: { saved: saving(REASSIGN, true), saveFailed: failed(REASSIGN), liveGone: GONE },
    savingReassignAcknowledged: {
      saveFailed: failed(REASSIGN),
      liveGone: GONE,
      livePrepare: OPEN,
      liveReassigned: reassigned([OTHER]),
    },
    reassigned: {
      bodyChange: saving(DUE_CHANGE),
      bodyReassign: saving(REASSIGN),
      bodyUnassignAll: saving(UNASSIGN_ALL),
      bodyReAdd: saving(RE_ADD),
      liveGone: GONE,
      livePrepare: OPEN,
      liveStillDue: OPEN,
      liveCompleted: done(DoneReason.Completed),
      liveUnassigned: reassigned([]),
      liveReAdded: OPEN,
    },
    nobodyAssigned: {
      bodyChange: saving(DUE_CHANGE),
      bodyReassign: saving(REASSIGN),
      bodyUnassignAll: saving(UNASSIGN_ALL),
      bodyReAdd: saving(RE_ADD),
      liveGone: GONE,
      livePrepare: OPEN,
      liveStillDue: OPEN,
      liveCompleted: done(DoneReason.Completed),
      liveReassigned: reassigned([OTHER]),
      liveReAdded: OPEN,
    },
    savingReAddAcknowledged: {
      saveFailed: failed(RE_ADD),
      liveGone: GONE,
      livePrepare: OPEN,
      liveReAdded: OPEN,
    },
    failedReassign: {
      confirmText: saving(COMPLETE),
      confirmBlank: saving(COMPLETE),
      bodyChange: saving(DUE_CHANGE),
      bodyReassign: saving(REASSIGN),
      bodyUnassignAll: saving(UNASSIGN_ALL),
      bodyReAdd: saving(RE_ADD),
      retry: saving(REASSIGN),
      liveGone: GONE,
    },
  },
};

function rowsOf(step: DialogStep, table: Row) {
  return Object.entries(table.states).flatMap(([from, state]) =>
    EVENT_NAMES.map((event) => ({ step, from, state, event, expected: table.listed[from][event] }))
  );
}

describe("stepTransition table", () => {
  it.each([...rowsOf(PREPARE, PREPARE_TABLE), ...rowsOf(ACTION, ACTION_TABLE)])(
    "$step.kind: $from + $event",
    ({ step, state, event, expected }) => {
      const next = stepTransition(step, state, EVENTS[event]);
      if (expected) expect(next).toEqual(expected);
      else expect(next).toBe(state);
    }
  );
});

describe("Prepare step", () => {
  it("starts done when the session was Ready at open", () => {
    const [step] = sessionSnapshot(S1, input([S1], []));
    expect(initialState(step, Some({ action: None, stillDue: true, viewerAssigned: true }))).toEqual(done(DoneReason.Prepared));
  });
});

describe("Action step", () => {
  it("is done as Moved when the due date moved elsewhere", () => {
    const rescheduled = action({ due_by: Some(NEXT_WEEK) });
    expect(stepTransition(ACTION, OPEN, liveEvent(present(rescheduled, false)))).toEqual(
      moved(NEXT_WEEK)
    );
  });

  it("takes the done reason from the pending change while the action isn't loaded", () => {
    const facts: Facts = Some({ action: None, stillDue: false, viewerAssigned: true });
    expect(stepTransition(ACTION, saving(DUE_CHANGE, true), liveEvent(facts))).toEqual(
      moved(NEXT_WEEK)
    );
  });

  it("always gives Moved a date", () => {
    // @ts-expect-error Moved requires movedTo
    const undated: StepState = { kind: StepStateKind.Done, reason: DoneReason.Moved };
    expect(undated.kind).toBe(StepStateKind.Done);
    const next = stepTransition(ACTION, OPEN, liveEvent(present(action({ due_by: Some(NEXT_WEEK) }), false)));
    expect(next.kind === StepStateKind.Done && next.reason === DoneReason.Moved && next.movedTo).toEqual(NEXT_WEEK);
  });
});

describe("liveFacts", () => {
  it("is Gone when the session is missing", () => {
    expect(liveFacts(ACTION, input([], [action()]))).toEqual(None);
    expect(liveFacts(PREPARE, input([], []))).toEqual(None);
  });

  it("is Gone when the action is missing", () => {
    expect(liveFacts(ACTION, input([S1], []))).toEqual(None);
  });

  it("reads an action the viewer no longer holds as present but not due", () => {
    const elsewhere = action({ assignee_ids: [OTHER] });
    expect(liveFacts(ACTION, input([S1], [elsewhere]))).toEqual(present(elsewhere, false));
  });

  it("is Gone when the due date was cleared", () => {
    expect(liveFacts(ACTION, input([S1], [action({ due_by: None })]))).toEqual(None);
  });

  it("reads the live action and whether it is still due", () => {
    expect(liveFacts(ACTION, input([S1], [action()]))).toEqual(present(action(), true));
    const onHold = action({ status: ItemStatus.OnHold });
    expect(liveFacts(ACTION, input([S1], [onHold]))).toEqual(present(onHold, false));
  });
});

describe("withOwnWrites", () => {
  const written = action({ assignee_ids: [OTHER] });
  const writes = new Map([[written.id, { relationshipId: S1.coaching_relationship_id, action: written }]]);

  it("supplies a written action the list no longer holds, so the step reads Reassigned rather than Gone", () => {
    const overlaid = withOwnWrites(input([S1], []), writes);
    expect(liveFacts(ACTION, overlaid)).toEqual(present(written, false));
    expect(stepTransition(ACTION, OPEN, liveEvent(liveFacts(ACTION, overlaid)))).toEqual(reassigned([OTHER]));
  });

  it("prefers the listed action once the list holds it again", () => {
    const listed = action({ assignee_ids: [OTHER, VIEWER] });
    expect(liveFacts(ACTION, withOwnWrites(input([S1], [listed]), writes))).toEqual(present(listed, true));
  });

  it("leaves an action someone else reassigned Gone", () => {
    expect(liveFacts(ACTION, withOwnWrites(input([S1], []), new Map()))).toEqual(None);
  });
});

describe("isStepDone", () => {
  it.each<[string, StepState, boolean]>([
    ["Done", done(DoneReason.Completed), true],
    ["Gone", GONE, true],
    ["Saving Completed", saving(COMPLETE), true],
    ["Saving MarkPrepared", saving(MARK_VIEWED), true],
    ["Saving Status WontDo", saving({ kind: ChangeKind.Status, status: ItemStatus.WontDo }), true],
    ["Open", OPEN, false],
    ["Failed", failed(COMPLETE), false],
    ["Saving Status InProgress", saving({ kind: ChangeKind.Status, status: ItemStatus.InProgress }), false],
    ["Saving DueDate", saving(DUE_CHANGE), false],
    ["Reassigned", reassigned([OTHER]), true],
    ["Nobody assigned", reassigned([]), true],
    ["Saving reassign", saving(REASSIGN), true],
    ["Saving unassign all", saving(UNASSIGN_ALL), true],
    ["Saving re-add", saving(RE_ADD), false],
    ["Failed reassign", failed(REASSIGN), false],
  ])("%s is %s", (_, state, expected) => {
    expect(isStepDone(state)).toBe(expected);
  });
});

describe("snapshots", () => {
  it("keeps task order, ids and kinds", () => {
    const s2 = personSession("s2", "Avery", "Tran", "2026-08-20T14:00:00");
    const tasks: Task[] = [
      { kind: TaskKind.Prepare, id: prepareTaskId("s2"), session: s2, preparation: { kind: PreparationKind.Set } },
      { kind: TaskKind.ActionDue, id: actionTaskId("a1"), session: S1, action: action() },
    ];
    expect(snapshotSteps(tasks)).toEqual([
      { kind: TaskKind.Prepare, id: prepareTaskId("s2"), session: s2, preparation: { kind: PreparationKind.Set } },
      ACTION,
    ]);
  });

  it("keeps a Ready session's preparation as Ready", () => {
    expect(sessionSnapshot(S1, input([S1], []))).toEqual([{ ...PREPARE, preparation: { kind: PreparationKind.Ready } }]);
  });

  it("snapshots a session that needs preparing with its preparation", () => {
    const s2 = personSession("s2", "Avery", "Tran", "2026-08-20T14:00:00");
    const [step] = sessionSnapshot(s2, input([s2], []));
    expect(step).toMatchObject({ preparation: { kind: PreparationKind.Set } });
  });

  it("follows Prepare with the actions the cards list under the session", () => {
    const earlier = { ...S1, id: "s1-wed", date: toSessionDate(local("2026-08-19T09:00:00")) };
    const target = { ...S1, id: "s1-thu", date: toSessionDate(local("2026-08-20T14:00:00")) };
    const claimed = action({ id: "c", due_by: Some(local("2026-08-19T12:00:00")) });
    const b = action({ id: "b", due_by: Some(local("2026-08-20T11:00:00")), created_at: local("2026-08-10T09:00:00") });
    const a = action({ id: "a", due_by: Some(local("2026-08-20T09:00:00")) });
    const data = input([earlier, target], [b, claimed, a]);
    const steps = sessionSnapshot(target, data);
    expect(steps.map((step) => step.id)).toEqual([prepareTaskId("s1-thu"), actionTaskId("a"), actionTaskId("b")]);
    const listed = tasksByWindow(data)[TaskWindow.ThisWeek].filter((task) => task.session.id === "s1-thu");
    expect(steps.slice(1)).toEqual(listed.filter((task) => task.kind === TaskKind.ActionDue));
  });
});

describe("view model", () => {
  const SARAH = personSession("sarah", "Sarah", "Lee", "2026-08-20T10:00:00");

  const dueToday = (id: string, sessionId: string, body: string) =>
    dueAction({ id, body, coaching_session_id: sessionId, due_by: Some(local("2026-08-18T09:00:00")) });
  const A1 = dueToday("a1", "ehab", "Draft the hiring plan");
  const A2 = dueToday("a2", "ehab", "Share the Q3 roadmap");
  const A3 = dueToday("a3", "priya", "Send the offsite agenda");
  const A4 = dueToday("a4", "sarah", "Review the budget");

  const prepareTask = (s: EnrichedCoachingSession, preparation: PrepareTask["preparation"]): Task => ({
    kind: TaskKind.Prepare,
    id: prepareTaskId(s.id),
    session: s,
    preparation,
  });
  const actionTask = (s: EnrichedCoachingSession, a: Action): Task => ({ kind: TaskKind.ActionDue, id: actionTaskId(a.id), session: s, action: a });

  const TASKS: Task[] = [
    prepareTask(EHAB, { kind: PreparationKind.Review, newCount: 2 }),
    actionTask(EHAB, A1),
    actionTask(EHAB, A2),
    prepareTask(PRIYA, { kind: PreparationKind.Set }),
    actionTask(PRIYA, A3),
  ];
  const STEPS = snapshotSteps(TASKS);
  const IDS = STEPS.map((step) => step.id);

  function sampleInput(sessions = [EHAB, PRIYA, SARAH], actions = [A1, A2, A3, A4]): TaskInput {
    const byRelationship = new Map<string, Action[]>();
    actions.forEach((a) => {
      const rel = `rel-${a.coaching_session_id}`;
      byRelationship.set(rel, [...(byRelationship.get(rel) ?? []), a]);
    });
    return { sessions, actionsByRelationship: byRelationship, history: [], viewerId: VIEWER, now: NOW, timezone: CHICAGO };
  }

  function statesFor(steps: DialogStep[], overrides: Record<number, StepState> = {}): Map<string, StepState> {
    return new Map(steps.map((step, index) => [step.id, overrides[index] ?? OPEN]));
  }

  const views = (overrides: Record<number, StepState> = {}, steps = STEPS, input = sampleInput()) =>
    stepViews(steps, statesFor(steps, overrides), input);

  const TODAY: YourTasksRequest = { kind: "window", window: TaskWindow.Today, start: None };
  const WEEK: YourTasksRequest = { kind: "window", window: TaskWindow.ThisWeek, start: None };
  const sessionRequest = (s: EnrichedCoachingSession): YourTasksRequest => ({ kind: "session", session: s });
  const noop = () => {};
  const DONE = done(DoneReason.Completed);

  describe("railFor", () => {
    it("groups the window's steps by session", () => {
      const rail = railFor(TODAY, views({ 1: DONE }), IDS[2], sampleInput(), noop);
      if (rail.kind !== StepRailKind.Grouped) throw new Error("expected a grouped rail");
      expect(rail.groups.map((group) => group.label)).toEqual(["Ehab · 2:30 PM", "Priya · 4:30 PM"]);
      expect(rail.groups.map((group) => group.id)).toEqual(["ehab", "priya"]);
      expect(rail.groups[0].person).toEqual({ userId: OTHER, initials: "EH" });
      const rows = rail.groups.flatMap((group) => group.steps);
      expect(rows.map((row) => row.value)).toEqual([
        "Review 2 topics",
        "Draft the hiring plan",
        "Share the Q3 roadmap",
        "Add topics",
        "Send the offsite agenda",
      ]);
      expect(rows.map((row) => row.id)).toEqual(IDS);
      expect(rows.every((row) => row.label === "")).toBe(true);
      expect(rows.filter((row) => row.current).map((row) => row.id)).toEqual([IDS[2]]);
      expect(rows.map((row) => row.done)).toEqual([false, true, false, false, false]);
      expect(rail.onSelect).toBe(noop);
    });

    it("marks a step done exactly as isStepDone does", () => {
      const states: Record<number, StepState> = { 0: saving(MARK_VIEWED), 1: GONE, 2: saving(DUE_CHANGE), 4: failed(COMPLETE) };
      const rail = railFor(TODAY, views(states), IDS[0], sampleInput(), noop);
      if (rail.kind !== StepRailKind.Grouped) throw new Error("expected a grouped rail");
      expect(rail.groups.flatMap((group) => group.steps).map((row) => row.done)).toEqual(
        STEPS.map((_, index) => isStepDone(states[index] ?? OPEN))
      );
    });

    it("labels a week group with the weekday and time", () => {
      const steps = snapshotSteps([actionTask(SARAH, A4)]);
      const rail = railFor(WEEK, views({}, steps), steps[0].id, sampleInput(), noop);
      if (rail.kind !== StepRailKind.Grouped) throw new Error("expected a grouped rail");
      expect(rail.groups[0].label).toBe("Sarah · Thu 10:00 AM");
    });

    it("is one flat row in session scope, headed by the person", () => {
      const steps = sessionSnapshot(PRIYA, sampleInput());
      const sessionViews = views({}, steps);
      const rail = railFor(sessionRequest(PRIYA), sessionViews, steps[0].id, sampleInput(), noop);
      expect(rail).toEqual({
        kind: StepRailKind.Flat,
        steps: [{ id: steps[0].id, label: "", value: "Add topics", done: false, current: true }],
      });
      expect(railHeaderOf(sessionRequest(PRIYA), sessionViews, sessionViews[0], sampleInput())).toEqual({
        kind: RailHeaderKind.Person,
        userId: OTHER,
        initials: "PP",
        fullName: "Priya Patel",
        detail: "Tue, Aug 18 · 4:30 PM",
      });
    });
  });

  it("positionOf counts steps, not headers", () => {
    expect(positionOf(views(), IDS[2])).toEqual({ index: 3, total: 5 });
  });

  describe("remaining", () => {
    it.each<[string, YourTasksRequest, Record<number, StepState>, string]>([
      ["2 done today", TODAY, { 0: DONE, 3: DONE }, "Today · 3 remaining"],
      ["all done today", TODAY, { 0: DONE, 1: DONE, 2: DONE, 3: DONE, 4: DONE }, "Today · All done"],
      ["2 done this week", WEEK, { 0: DONE, 3: DONE }, "This week · 3 remaining"],
      ["all done this week", WEEK, { 0: DONE, 1: DONE, 2: DONE, 3: DONE, 4: DONE }, "This week · All done"],
    ])("%s", (_, request, states, text) => {
      const all = views(states);
      expect(railHeaderOf(request, all, all[0], sampleInput())).toEqual({ kind: RailHeaderKind.Text, text });
    });
  });

  describe("nextStepAfterConfirm", () => {
    it("goes forward to the next step not done", () => {
      expect(nextStepAfterConfirm(views({ 0: DONE, 1: DONE }), IDS[1])).toEqual(Some(IDS[2]));
    });

    it("wraps to the first step not done", () => {
      expect(nextStepAfterConfirm(views({ 2: DONE, 3: DONE, 4: DONE }), IDS[4])).toEqual(Some(IDS[0]));
    });

    it("is None when every step is done", () => {
      expect(nextStepAfterConfirm(views({ 0: DONE, 1: DONE, 2: DONE, 3: DONE, 4: DONE }), IDS[2])).toEqual(None);
    });

    it("skips done steps across the group boundary", () => {
      expect(nextStepAfterConfirm(views({ 1: DONE, 2: DONE, 3: GONE }), IDS[1])).toEqual(Some(IDS[4]));
    });
  });

  describe("adjacentStep", () => {
    it("is None at the ends", () => {
      expect(adjacentStep(views(), IDS[0], -1)).toEqual(None);
      expect(adjacentStep(views(), IDS[4], 1)).toEqual(None);
    });

    it("moves across groups", () => {
      expect(adjacentStep(views(), IDS[2], 1)).toEqual(Some(IDS[3]));
      expect(adjacentStep(views(), IDS[3], -1)).toEqual(Some(IDS[2]));
    });
  });

  describe("leadFor", () => {
    const ctx = { allDone: false, topicCount: 2, draftHasText: false };
    const on = { confirm: () => {}, close: () => {} };
    const viewAt = (index: number, state: StepState): StepView => views({ [index]: state })[index];
    const prepare = (state: StepState) => viewAt(3, state);
    const act = (state: StepState) => viewAt(1, state);
    const hint = (text: string): StepDialogLead => ({ kind: "hint", text });
    const confirm = (label: string, onConfirm = on.confirm, disabled = false): StepDialogLead => ({
      kind: "confirm",
      label,
      disabled,
      pending: false,
      onConfirm,
    });
    const MARK_PREPARED = confirm("Mark prepared");
    const MARK_COMPLETED = confirm("Mark completed");

    it("is Close when every step is done, even on an open step", () => {
      expect(leadFor(act(OPEN), { ...ctx, allDone: true }, on)).toEqual(confirm("Close", on.close));
    });

    it.each([
      ["Prepare", 3],
      ["Action", 1],
    ])("%s Gone no longer needs you", (_, index) => {
      expect(leadFor(viewAt(index, GONE), ctx, on)).toEqual(hint("This no longer needs you."));
    });

    it.each<[string, StepState]>([
      ["Done", done(DoneReason.Prepared)],
      ["Saving", saving(MARK_VIEWED)],
    ])("Prepare %s reads Prepared.", (_, state) => {
      expect(leadFor(prepare(state), ctx, on)).toEqual(hint("Prepared."));
    });

    it.each<[string, StepState]>([
      ["Open", OPEN],
      ["Failed", failed(MARK_VIEWED)],
    ])("Prepare %s with topics confirms Mark prepared", (_, state) => {
      expect(leadFor(prepare(state), ctx, on)).toEqual(MARK_PREPARED);
    });

    it("disables Mark prepared with no topics and no draft", () => {
      expect(leadFor(prepare(OPEN), { ...ctx, topicCount: 0 }, on)).toEqual(confirm("Mark prepared", on.confirm, true));
    });

    it("enables Mark prepared with no topics but draft text", () => {
      expect(leadFor(prepare(OPEN), { ...ctx, topicCount: 0, draftHasText: true }, on)).toEqual(MARK_PREPARED);
    });

    it.each<[string, StepState, string]>([
      ["Completed", done(DoneReason.Completed), "Completed. Change the status to reopen it."],
      ["On hold", done(DoneReason.OnHold), "On hold. Change the status to reopen it."],
      ["Closed", done(DoneReason.Closed), "Closed. Change the status to reopen it."],
      ["Moved", moved(local("2026-08-25T09:00:00")), "Moved to Aug 25."],
      ["Reassigned", reassigned([OTHER]), "Reassigned to Ehab. Add yourself to reopen it."],
      ["Nobody assigned", reassigned([]), "Nobody is assigned. Add yourself to reopen it."],
    ])("Action Done %s hints exactly", (_, state, text) => {
      expect(leadFor(act(state), ctx, on)).toEqual(hint(text));
    });

    it.each<[string, PendingChange, string]>([
      ["Completed", COMPLETE, "Completed. Change the status to reopen it."],
      ["Status WontDo", { kind: ChangeKind.Status, status: ItemStatus.WontDo }, "Closed. Change the status to reopen it."],
      ["Status OnHold", { kind: ChangeKind.Status, status: ItemStatus.OnHold }, "On hold. Change the status to reopen it."],
      ["reassign", REASSIGN, "Reassigned to Ehab. Add yourself to reopen it."],
      ["unassign all", UNASSIGN_ALL, "Nobody is assigned. Add yourself to reopen it."],
    ])("Action Saving %s hints its target", (_, change, text) => {
      expect(leadFor(act(saving(change)), ctx, on)).toEqual(hint(text));
    });

    it.each<[string, StepState]>([
      ["Open", OPEN],
      ["Failed", failed(COMPLETE)],
      ["Saving Status InProgress", saving({ kind: ChangeKind.Status, status: ItemStatus.InProgress })],
      ["Saving DueDate", saving(DUE_CHANGE)],
      ["Saving re-add", saving(RE_ADD)],
      ["Failed reassign", failed(REASSIGN)],
    ])("Action %s confirms Mark completed", (_, state) => {
      expect(leadFor(act(state), ctx, on)).toEqual(MARK_COMPLETED);
    });
  });

  describe("pane", () => {
    const [ehabPrepare, a1, , priyaPrepare] = views();
    const sarahSteps = snapshotSteps([prepareTask(SARAH, { kind: PreparationKind.Set }), actionTask(SARAH, A4)]);
    const [sarahPrepare, sarahAction] = views({}, sarahSteps);

    it("titles each step", () => {
      expect(paneTitle(ehabPrepare, VIEWER)).toBe("Review Ehab's 2 topics");
      expect(paneTitle(priyaPrepare, VIEWER)).toBe("Add topics for Priya");
      expect(paneTitle(a1, VIEWER)).toBe("Draft the hiring plan");
    });

    it("titles a session that was Ready at open", () => {
      const ready = { ...SARAH, topics: READY };
      const steps = sessionSnapshot(ready, sampleInput([ready]));
      const [view] = views({}, steps, sampleInput([ready]));
      expect(paneTitle(view, VIEWER)).toBe("Prepare for Sarah");
      expect(railFor(sessionRequest(ready), [view], steps[0].id, sampleInput([ready]), noop)).toMatchObject({
        steps: [{ value: "Review topics" }],
      });
    });

    it.each<[string, () => StepView, string]>([
      ["Ehab, within the hour", () => ehabPrepare, "Today 2:30 PM · in 30 min"],
      ["Priya, over an hour away", () => priyaPrepare, "Today 4:30 PM"],
      ["an action today", () => a1, "Due before today's 2:30 PM session with Ehab"],
      ["Sarah's Prepare on Thursday", () => sarahPrepare, "Thu 10:00 AM"],
      ["Sarah's action on Thursday", () => sarahAction, "Due before Thursday's 10:00 AM session with Sarah"],
    ])("sublines %s", (_, view, text) => {
      expect(paneSubline(view(), NOW, CHICAGO, VIEWER)).toBe(text);
    });

    it("keeps a gone action's opened body as its title and rail row", () => {
      const gone = views({ 1: GONE }, STEPS, sampleInput([EHAB, PRIYA], [A2, A3]));
      expect(paneTitle(gone[1], VIEWER)).toBe("Draft the hiring plan");
      const rail = railFor(TODAY, gone, IDS[1], sampleInput(), noop);
      if (rail.kind !== StepRailKind.Grouped) throw new Error("expected a grouped rail");
      expect(rail.groups[0].steps[1]).toMatchObject({ value: "Draft the hiring plan", done: true });
    });

    it("prefers the live action and session over the snapshot", () => {
      const edited = { ...A1, body: "  Draft the hiring plan v2 " };
      const live = views({}, STEPS, sampleInput([EHAB, PRIYA], [edited, A2, A3]));
      expect(live[1].action).toEqual(Some(edited));
      expect(paneTitle(live[1], VIEWER)).toBe("Draft the hiring plan v2");
    });

    it("falls back to the opened session when the live one is gone", () => {
      const live = views({ 3: GONE }, STEPS, sampleInput([EHAB], [A1, A2]));
      expect(live[3].session).toBe(PRIYA);
      expect(paneTitle(live[3], VIEWER)).toBe("Add topics for Priya");
    });
  });

  it.each<[string, YourTasksRequest, string]>([
    ["today", TODAY, "Your tasks"],
    ["this week", WEEK, "Your tasks"],
    ["a session", sessionRequest(PRIYA), "Prepare"],
  ])("titles the dialog for %s", (_, request, title) => {
    expect(dialogTitle(request)).toBe(title);
  });
});
