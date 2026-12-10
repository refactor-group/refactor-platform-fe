import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Settings } from "ts-luxon";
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
  titleMarkFor,
} from "@/lib/your-tasks-dialog-model";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import {
  ChangeKind,
  type DialogStep,
  type PendingChange,
  type StepEvent,
  StepEventKind,
  type StepState,
  StepStateKind,
  initialState,
  isStepDone,
  isStepSettled,
  liveFacts,
  reviewNotRecorded,
  stepTransition,
} from "@/lib/your-tasks-dialog-state";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { ItemStatus } from "@/types/general";
import { type Option, None, Some } from "@/types/option";
import { CHICAGO, EHAB, NOW, OTHER, PRIYA, VIEWER, dueAction, local, personSession, topic } from "./your-tasks-fixtures";
import type { WireInstant } from "@/types/wire-instant";
import { microsWireOf } from "../test-utils";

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
    dueZone: CHICAGO,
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

const markViewed = (text: Option<string> = None): PendingChange => ({ kind: ChangeKind.MarkViewed, text });
const MARK_REVIEWED: PendingChange = { kind: ChangeKind.MarkReviewed, version: action().updated_at_wire };
const COMPLETE: PendingChange = { kind: ChangeKind.Status, status: ItemStatus.Completed };
const DUE_CHANGE: PendingChange = { kind: ChangeKind.DueDate, dueBy: NEXT_WEEK };
const REASSIGN: PendingChange = { kind: ChangeKind.Assignees, assigneeIds: [OTHER] };

const V0 = action().updated_at_wire;
const baseOf = (change: PendingChange): Option<WireInstant> => (change.kind === ChangeKind.MarkViewed ? None : Some(V0));
const saving = (
  change: PendingChange,
  acknowledged = false,
  queued: Option<PendingChange> = None,
  base: Option<WireInstant> = baseOf(change)
): StepState => ({ kind: StepStateKind.Saving, change, base, acknowledged, queued });
const failed = (change: PendingChange): StepState => ({ kind: StepStateKind.Failed, change, base: baseOf(change) });
const REVIEWED: StepState = { kind: StepStateKind.Done };
const OPEN: StepState = { kind: StepStateKind.Open };
const GONE: StepState = { kind: StepStateKind.Gone };

/** Reviewed since it last changed. */
const reviewed = (a: Action): Action => ({ ...a, viewer_last_reviewed_at: Some(a.updated_at_wire) });
/** Reviewed before, changed since. */
const changed = (a: Action): Action => ({ ...a, viewer_last_reviewed_at: Some(microsWireOf(a.updated_at.minus({ hours: 1 }))) });
const newer = (a: Action): Action => ({
  ...a,
  updated_at: a.updated_at.plus({ minutes: 1 }),
  updated_at_wire: microsWireOf(a.updated_at.plus({ minutes: 1 })),
});
const changedAfterReview = (a: Action): Action => ({
  ...a,
  updated_at: a.updated_at.plus({ minutes: 5 }),
  updated_at_wire: microsWireOf(a.updated_at.plus({ minutes: 5 })),
  viewer_last_reviewed_at: Some(a.updated_at_wire),
});

type Facts = ReturnType<typeof liveFacts>;
const present = (live: Action, stillDue: boolean): Facts => Some({ action: Some(live), stillDue });
const liveEvent = (facts: Facts): StepEvent => ({ kind: StepEventKind.Live, facts });
const MOVED_AWAY = action({ due_by: Some(NEXT_WEEK) });

const EVENTS = {
  confirmText: { kind: StepEventKind.Confirm, pendingText: "Hiring plan" },
  confirmBlank: { kind: StepEventKind.Confirm, pendingText: "  " },
  review: { kind: StepEventKind.Review, version: action().updated_at_wire },
  bodyChange: { kind: StepEventKind.BodyChange, change: DUE_CHANGE, version: V0 },
  bodyStatus: { kind: StepEventKind.BodyChange, change: COMPLETE, version: V0 },
  bodyReassign: { kind: StepEventKind.BodyChange, change: REASSIGN, version: V0 },
  saved: { kind: StepEventKind.Saved },
  saveFailed: { kind: StepEventKind.SaveFailed },
  retry: { kind: StepEventKind.Retry },
  liveGone: liveEvent(None),
  livePrepare: liveEvent(Some({ action: None, stillDue: true })),
  liveUnreviewed: liveEvent(present(action(), true)),
  liveChanged: liveEvent(present(changed(action()), true)),
  liveChangedAfterReview: liveEvent(present(changedAfterReview(action()), true)),
  liveReviewed: liveEvent(present(reviewed(action()), true)),
  liveCompleted: liveEvent(present(action({ status: ItemStatus.Completed }), true)),
  liveCompletedReviewed: liveEvent(present(reviewed(action({ status: ItemStatus.Completed })), true)),
  liveLeftReviewed: liveEvent(present(reviewed(MOVED_AWAY), false)),
  liveLeftUnreviewed: liveEvent(present(MOVED_AWAY, false)),
  liveNewer: liveEvent(present(newer(action()), true)),
  liveNewerReviewed: liveEvent(present(reviewed(newer(action())), true)),
  liveCompletedNewer: liveEvent(present(newer(action({ status: ItemStatus.Completed })), true)),
} satisfies Record<string, StepEvent>;
type EventName = keyof typeof EVENTS;
const EVENT_NAMES = Object.keys(EVENTS) as EventName[];

const ADD_TOPIC = markViewed(Some("Hiring plan"));
const MARK_VIEWED = markViewed();

/** Listed rows only; every other state × event pair must return the same object. */
type Row = { states: Record<string, StepState>; listed: Record<string, Partial<Record<EventName, StepState>>> };

const PREPARE_TABLE: Row = {
  states: {
    open: OPEN,
    savingAddTopic: saving(ADD_TOPIC),
    savingMarkViewed: saving(MARK_VIEWED),
    done: REVIEWED,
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
    savingMarkViewed: { saved: REVIEWED, saveFailed: failed(MARK_VIEWED), liveGone: GONE },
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

const BODY_WRITES = {
  bodyChange: saving(DUE_CHANGE),
  bodyStatus: saving(COMPLETE),
  bodyReassign: saving(REASSIGN),
};

/** A body change while Saving waits behind the current write. */
const queuedBehind = (change: PendingChange, acknowledged: boolean) => ({
  bodyChange: saving(change, acknowledged, Some(DUE_CHANGE)),
  bodyStatus: saving(change, acknowledged, Some(COMPLETE)),
  bodyReassign: saving(change, acknowledged, Some(REASSIGN)),
});

const ACTION_TABLE: Row = {
  states: {
    open: OPEN,
    saving: saving(MARK_REVIEWED),
    savingAcknowledged: saving(MARK_REVIEWED, true),
    savingStatusAcknowledged: saving(COMPLETE, true),
    savingQueued: saving(COMPLETE, false, Some(DUE_CHANGE)),
    savingAcknowledgedQueued: saving(COMPLETE, true, Some(DUE_CHANGE)),
    done: REVIEWED,
    failed: failed(MARK_REVIEWED),
    gone: GONE,
  },
  listed: {
    open: {
      review: saving(MARK_REVIEWED),
      ...BODY_WRITES,
      liveGone: GONE,
      liveReviewed: REVIEWED,
      liveCompletedReviewed: REVIEWED,
      liveLeftReviewed: GONE,
      liveLeftUnreviewed: GONE,
      liveNewerReviewed: REVIEWED,
    },
    saving: {
      ...queuedBehind(MARK_REVIEWED, false),
      saved: saving(MARK_REVIEWED, true),
      saveFailed: failed(MARK_REVIEWED),
      liveGone: GONE,
    },
    savingAcknowledged: {
      ...queuedBehind(MARK_REVIEWED, true),
      saveFailed: failed(MARK_REVIEWED),
      liveGone: GONE,
      liveReviewed: REVIEWED,
      liveCompletedReviewed: REVIEWED,
      liveLeftReviewed: REVIEWED,
      // The refetch shows no review: it didn't record.
      liveUnreviewed: OPEN,
      liveChanged: OPEN,
      liveChangedAfterReview: OPEN,
      liveCompleted: OPEN,
      liveLeftUnreviewed: GONE,
      liveNewer: OPEN,
      liveNewerReviewed: REVIEWED,
      liveCompletedNewer: OPEN,
    },
    // Settles only on a version newer than its base: Done with the review, Open without.
    savingStatusAcknowledged: {
      ...queuedBehind(COMPLETE, true),
      saveFailed: failed(COMPLETE),
      liveGone: GONE,
      liveChangedAfterReview: OPEN,
      liveNewer: OPEN,
      liveNewerReviewed: REVIEWED,
      liveCompletedNewer: OPEN,
    },
    savingQueued: {
      ...queuedBehind(COMPLETE, false),
      saved: saving(COMPLETE, true, Some(DUE_CHANGE)),
      saveFailed: saving(DUE_CHANGE),
      liveGone: GONE,
    },
    // Settling sends the queued change instead, based on the newer version.
    savingAcknowledgedQueued: {
      ...queuedBehind(COMPLETE, true),
      saveFailed: saving(DUE_CHANGE),
      liveGone: GONE,
      liveChangedAfterReview: saving(DUE_CHANGE, false, None, Some(changedAfterReview(action()).updated_at_wire)),
      liveNewer: saving(DUE_CHANGE, false, None, Some(newer(action()).updated_at_wire)),
      liveNewerReviewed: saving(DUE_CHANGE, false, None, Some(newer(action()).updated_at_wire)),
      liveCompletedNewer: saving(DUE_CHANGE, false, None, Some(newer(action()).updated_at_wire)),
    },
    done: {
      ...BODY_WRITES,
      liveGone: GONE,
      liveCompleted: OPEN,
      liveUnreviewed: OPEN,
      liveChanged: OPEN,
      liveChangedAfterReview: OPEN,
      liveLeftUnreviewed: GONE,
      liveNewer: OPEN,
      liveCompletedNewer: OPEN,
    },
    failed: {
      review: saving(MARK_REVIEWED),
      ...BODY_WRITES,
      retry: saving(MARK_REVIEWED),
      liveGone: GONE,
    },
    gone: {},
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
    expect(initialState(step, Some({ action: None, stillDue: true }))).toEqual(REVIEWED);
  });
});

describe("Action step", () => {
  const confirmed = (state: StepState) => stepTransition(ACTION, state, EVENTS.review);

  it("opens an unreviewed Completed action as Open, whatever its status", () => {
    [ItemStatus.Completed, ItemStatus.OnHold, ItemStatus.WontDo, ItemStatus.NotStarted].forEach((status) => {
      const a = action({ status });
      expect(initialState(ACTION, liveFacts(ACTION, input([S1], [a])))).toEqual(OPEN);
    });
  });

  it("opens a reviewed action as Done", () => {
    expect(initialState(ACTION, liveFacts(ACTION, input([S1], [reviewed(action())])))).toEqual(REVIEWED);
  });

  it("opens a changed action as Open", () => {
    expect(initialState(ACTION, liveFacts(ACTION, input([S1], [changed(action())])))).toEqual(OPEN);
  });

  it("goes Mark reviewed, Saving, then Done once the list shows the review", () => {
    const pending = confirmed(OPEN);
    expect(pending).toEqual(saving(MARK_REVIEWED));
    expect(isStepDone(pending)).toBe(true);
    const acknowledged = stepTransition(ACTION, pending, EVENTS.saved);
    expect(stepTransition(ACTION, pending, EVENTS.liveUnreviewed)).toBe(pending);
    expect(stepTransition(ACTION, acknowledged, EVENTS.liveReviewed)).toEqual(REVIEWED);
  });

  it("reopens a saved Mark reviewed whose review didn't record", () => {
    const acknowledged = stepTransition(ACTION, confirmed(OPEN), EVENTS.saved);
    const settled = stepTransition(ACTION, acknowledged, EVENTS.liveUnreviewed);
    expect(settled).toEqual(OPEN);
    expect(reviewNotRecorded(acknowledged, settled, Some(action()))).toBe(true);
  });

  it("reopens without a lost review when the other person changed the action after the version sent", () => {
    const acknowledged = stepTransition(ACTION, confirmed(OPEN), EVENTS.saved);
    const settled = stepTransition(ACTION, acknowledged, EVENTS.liveChangedAfterReview);
    expect(settled).toEqual(OPEN);
    expect(reviewNotRecorded(acknowledged, settled, Some(changedAfterReview(action())))).toBe(false);
  });

  it("reviews through a status change, settling once the list reads a newer version", () => {
    const pending = stepTransition(ACTION, OPEN, EVENTS.bodyStatus);
    expect(pending).toEqual(saving(COMPLETE));
    const acknowledged = stepTransition(ACTION, pending, EVENTS.saved);
    expect(stepTransition(ACTION, acknowledged, EVENTS.liveCompletedReviewed)).toBe(acknowledged);
    expect(stepTransition(ACTION, acknowledged, EVENTS.liveNewerReviewed)).toEqual(REVIEWED);
  });

  it("reopens a saved status change whose review didn't record", () => {
    const acknowledged = stepTransition(ACTION, stepTransition(ACTION, OPEN, EVENTS.bodyStatus), EVENTS.saved);
    const settled = stepTransition(ACTION, acknowledged, EVENTS.liveCompletedNewer);
    expect(settled).toEqual(OPEN);
    expect(reviewNotRecorded(acknowledged, settled, Some(newer(action({ status: ItemStatus.Completed }))))).toBe(false);
  });

  it("reopens a reviewed step when the other person changes the action", () => {
    expect(stepTransition(ACTION, REVIEWED, EVENTS.liveChanged)).toEqual(OPEN);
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

  it("keeps an action assigned to someone else in the set", () => {
    const theirs = action({ assignee_ids: [OTHER] });
    expect(liveFacts(ACTION, input([S1], [theirs]))).toEqual(present(theirs, true));
  });

  it("reads an action whose due date left the session as present but not due", () => {
    expect(liveFacts(ACTION, input([S1], [MOVED_AWAY]))).toEqual(present(MOVED_AWAY, false));
    const undated = action({ due_by: None });
    expect(liveFacts(ACTION, input([S1], [undated]))).toEqual(present(undated, false));
  });

  it("keeps any status in the set", () => {
    const onHold = action({ status: ItemStatus.OnHold });
    expect(liveFacts(ACTION, input([S1], [onHold]))).toEqual(present(onHold, true));
  });
});

describe("isStepDone", () => {
  it.each<[string, StepState, boolean]>([
    ["Done", REVIEWED, true],
    ["Gone", GONE, true],
    ["Saving Mark reviewed", saving(MARK_REVIEWED), true],
    ["Saving MarkViewed", saving(MARK_VIEWED), true],
    ["Saving Status InProgress", saving({ kind: ChangeKind.Status, status: ItemStatus.InProgress }), true],
    ["Saving DueDate", saving(DUE_CHANGE), true],
    ["Saving reassign", saving(REASSIGN), true],
    ["Open", OPEN, false],
    ["Failed", failed(MARK_REVIEWED), false],
  ])("%s is %s", (_, state, expected) => {
    expect(isStepDone(state)).toBe(expected);
  });
});

describe("isStepSettled", () => {
  it.each<[string, StepState, boolean]>([
    ["Done", REVIEWED, true],
    ["Gone", GONE, true],
    ["Saving", saving(MARK_REVIEWED), false],
    ["Open", OPEN, false],
    ["Failed", failed(MARK_REVIEWED), false],
  ])("%s is %s", (_, state, expected) => {
    expect(isStepSettled(state)).toBe(expected);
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
    return { sessions, actionsByRelationship: byRelationship, history: [], viewerId: VIEWER, now: NOW, timezone: CHICAGO, dueZone: CHICAGO };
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
  const DONE = REVIEWED;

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
      const states: Record<number, StepState> = { 0: saving(MARK_VIEWED), 1: GONE, 2: saving(DUE_CHANGE), 4: failed(MARK_REVIEWED) };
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
        onSelect: Some(noop),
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
    const ctx = { allDone: false, topicCount: 2, draftHasText: false, creating: false };
    const on = { confirm: () => {}, close: () => {} };
    const viewAt = (index: number, state: StepState): StepView => views({ [index]: state })[index];
    const prepare = (state: StepState) => viewAt(3, state);
    const act = (state: StepState) => viewAt(1, state);
    const confirm = (label: string, onConfirm = on.confirm, disabled = false): StepDialogLead => ({
      kind: "confirm",
      label,
      disabled,
      pending: false,
      onConfirm,
    });
    const MARK_REVIEWED_LEAD = confirm("Mark reviewed");
    const NO_LEAD: StepDialogLead = { kind: "none" };

    it("is Close when every step is done, even on an open step", () => {
      expect(leadFor(act(OPEN), { ...ctx, allDone: true }, on)).toEqual(confirm("Close", on.close));
    });

    it.each<[string, () => StepView]>([
      ["a done topics step", () => prepare(REVIEWED)],
      ["a done action step", () => act(REVIEWED)],
      ["a Gone step", () => act(GONE)],
    ])("is Close on %s when every step is done", (_, view) => {
      expect(leadFor(view(), { ...ctx, allDone: true }, on)).toEqual(confirm("Close", on.close));
    });

    it.each([
      ["Prepare", 3],
      ["Action", 1],
    ])("%s Gone has an empty lead", (_, index) => {
      expect(leadFor(viewAt(index, GONE), ctx, on)).toEqual(NO_LEAD);
    });

    it.each<[string, StepState]>([
      ["Done", REVIEWED],
      ["Saving", saving(MARK_VIEWED)],
    ])("Prepare %s has an empty lead", (_, state) => {
      expect(leadFor(prepare(state), ctx, on)).toEqual(NO_LEAD);
    });

    it.each<[string, StepState]>([
      ["Open", OPEN],
      ["Failed", failed(MARK_VIEWED)],
    ])("Prepare %s with topics confirms Mark reviewed", (_, state) => {
      expect(leadFor(prepare(state), ctx, on)).toEqual(MARK_REVIEWED_LEAD);
    });

    it("disables Mark reviewed on a topics step with no topics and no draft", () => {
      expect(leadFor(prepare(OPEN), { ...ctx, topicCount: 0 }, on)).toEqual(confirm("Mark reviewed", on.confirm, true));
    });

    it("disables Mark reviewed on a topics step while a topic add is in flight", () => {
      expect(leadFor(prepare(OPEN), { ...ctx, creating: true }, on)).toEqual(confirm("Mark reviewed", on.confirm, true));
    });

    it("enables Mark reviewed on a topics step with no topics but draft text", () => {
      expect(leadFor(prepare(OPEN), { ...ctx, topicCount: 0, draftHasText: true }, on)).toEqual(MARK_REVIEWED_LEAD);
    });

    it.each<[string, StepState]>([
      ["Done", REVIEWED],
      ["Saving Mark reviewed", saving(MARK_REVIEWED)],
      ["Saving Completed", saving(COMPLETE)],
      ["Saving Status OnHold", saving({ kind: ChangeKind.Status, status: ItemStatus.OnHold })],
      ["Saving Status InProgress", saving({ kind: ChangeKind.Status, status: ItemStatus.InProgress })],
      ["Saving DueDate", saving(DUE_CHANGE)],
      ["Saving reassign", saving(REASSIGN)],
    ])("Action %s has an empty lead", (_, state) => {
      expect(leadFor(act(state), ctx, on)).toEqual(NO_LEAD);
    });

    it.each<[string, StepState]>([
      ["Open", OPEN],
      ["Failed", failed(MARK_REVIEWED)],
      ["Failed reassign", failed(REASSIGN)],
    ])("Action %s confirms Mark reviewed", (_, state) => {
      expect(leadFor(act(state), ctx, on)).toEqual(MARK_REVIEWED_LEAD);
    });
  });

  describe("titleMarkFor", () => {
    it.each<[string, StepState, boolean]>([
      ["Open", OPEN, false],
      ["Failed", failed(MARK_REVIEWED), false],
      ["Saving", saving(MARK_REVIEWED), true],
      ["Done", REVIEWED, true],
      ["Gone", GONE, true],
    ])("marks %s as done: %s", (_, state, done) => {
      expect(titleMarkFor(views({ 1: state })[1])).toEqual({ done, doneLabel: "Done", notDoneLabel: "Not done" });
    });
  });

  describe("a session with an unreviewed Completed, a reviewed open and a changed action", () => {
    // From an earlier session, so all three are in Ehab's Due set.
    const earlier = { coaching_session_id: "earlier" };
    const completed = { ...A1, ...earlier, status: ItemStatus.Completed };
    const reviewedOpen = { ...reviewed(A2), ...earlier };
    const changedA3 = { ...changed(A3), ...earlier };
    const steps = snapshotSteps([actionTask(EHAB, completed), actionTask(EHAB, reviewedOpen), actionTask(EHAB, changedA3)]);
    const data: TaskInput = { ...sampleInput([EHAB], []), history: [EHAB], actionsByRelationship: new Map([["rel-ehab", [completed, reviewedOpen, changedA3]]]) };
    const states = new Map(steps.map((step) => [step.id, initialState(step, liveFacts(step, data))]));
    const all = stepViews(steps, states, data);
    const on = { confirm: () => {}, close: () => {} };
    const ctx = { allDone: false, topicCount: 0, draftHasText: false };

    it("counts 2 remaining", () => {
      expect(railHeaderOf(TODAY, all, all[0], data)).toEqual({ kind: RailHeaderKind.Text, text: "Today · 2 remaining" });
    });

    it("confirms Mark reviewed on the open steps and leaves the reviewed one empty", () => {
      expect(all.map((view) => leadFor(view, ctx, on))).toEqual([
        { kind: "confirm", label: "Mark reviewed", disabled: false, pending: false, onConfirm: on.confirm },
        { kind: "none" },
        { kind: "confirm", label: "Mark reviewed", disabled: false, pending: false, onConfirm: on.confirm },
      ]);
    });

    it("flags only the changed action", () => {
      expect(all.map((view) => view.changed)).toEqual([false, false, true]);
    });

    it("puts a changed notice on the changed action's rail row only", () => {
      const rail = railFor(TODAY, all, steps[0].id, data, () => {});
      if (rail.kind !== StepRailKind.Grouped) throw new Error("expected a grouped rail");
      expect(rail.groups.flatMap((group) => group.steps).map((row) => row.notice)).toEqual([undefined, undefined, "changed"]);
      expect(rail.groups[0].steps[0]).not.toHaveProperty("notice");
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
      ["an action today", () => a1, "Action due before today's 2:30 PM session with Ehab"],
      ["Sarah's Prepare on Thursday", () => sarahPrepare, "Thu 10:00 AM"],
      ["Sarah's action on Thursday", () => sarahAction, "Action due before Thursday's 10:00 AM session with Sarah"],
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
