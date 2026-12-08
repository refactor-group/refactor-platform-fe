import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DateTime, Settings } from "ts-luxon";
import { StepRailKind } from "@/components/ui/step-dialog";
import { TaskWindow } from "@/lib/briefing-window";
import { PreparationKind } from "@/lib/session-readiness";
import { toSessionDate } from "@/lib/session-window";
import { type PrepareTask, type Task, type TaskInput, TaskKind, actionTaskId, prepareTaskId } from "@/lib/your-tasks";
import {
  ChangeKind,
  ConfirmKind,
  type DialogScope,
  DialogScopeKind,
  type DialogStep,
  DoneReason,
  LeadKind,
  type LeadView,
  type LiveFacts,
  LiveKind,
  type PendingChange,
  PrepareStage,
  type StepEvent,
  StepEventKind,
  type StepState,
  StepStateKind,
  type StepView,
  adjacentStep,
  dialogTitle,
  initialState,
  isStepDone,
  isStepSaving,
  leadFor,
  liveFacts,
  nextStepAfterConfirm,
  paneSubline,
  paneTitle,
  positionOf,
  railFor,
  railHeaderText,
  remainingCount,
  sessionSnapshot,
  snapshotSteps,
  stepTransition,
  stepViews,
} from "@/lib/your-tasks-dialog-model";
import type { Action } from "@/types/action";
import { RelationshipKind } from "@/types/coaching-relationship";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { defaultCoachingSessionTopic } from "@/types/coaching-session-topic";
import { ItemStatus } from "@/types/general";
import { type Option, None, Some } from "@/types/option";
import { createMockAction, createMockEnrichedSession, mockParticipants } from "../test-utils";

const CHICAGO = "America/Chicago";
const VIEWER = "coach-1";
const NOW = DateTime.fromISO("2026-11-19T10:00:00", { zone: CHICAGO });
const NEXT_WEEK = DateTime.fromISO("2026-11-27T09:00:00", { zone: CHICAGO });

const local = (iso: string) => DateTime.fromISO(iso, { zone: CHICAGO });

const READY = Some([{ ...defaultCoachingSessionTopic(), user_id: VIEWER, created_at: local("2026-11-01T09:00:00") }]);

function session(id: string, start: string, overrides: Partial<EnrichedCoachingSession> = {}): EnrichedCoachingSession {
  return createMockEnrichedSession({ id, date: toSessionDate(local(start)), topics: READY, ...overrides });
}

function action(overrides: Partial<Action> = {}): Action {
  return createMockAction({
    id: "a1",
    coaching_session_id: "prev",
    due_by: Some(local("2026-11-18T09:00:00")),
    created_at: local("2026-11-01T09:00:00"),
    updated_at: local("2026-11-01T09:00:00"),
    status_changed_at: local("2026-11-01T09:00:00"),
    assignee_ids: [VIEWER],
    status: ItemStatus.InProgress,
    ...overrides,
  });
}

const PREV = session("prev", "2026-11-12T14:00:00");
const S1 = session("s1", "2026-11-20T14:00:00");

function input(sessions: EnrichedCoachingSession[], actions: Action[]): TaskInput {
  return {
    sessions,
    actionsByRelationship: new Map([["rel-1", actions]]),
    history: [PREV, ...sessions],
    viewerId: VIEWER,
    now: NOW,
    timezone: CHICAGO,
  };
}

const PREPARE: DialogStep = {
  id: prepareTaskId("s1"),
  kind: TaskKind.Prepare,
  sessionId: "s1",
  actionId: None,
  readyAtOpen: false,
  opened: { session: S1, action: None, preparation: Some({ kind: PreparationKind.Set }) },
};
const ACTION: DialogStep = {
  id: actionTaskId("a1"),
  kind: TaskKind.ActionDue,
  sessionId: "s1",
  actionId: Some("a1"),
  readyAtOpen: false,
  opened: { session: S1, action: Some(action()), preparation: None },
};

const markPrepared = (stage: PrepareStage, text: Option<string> = None): PendingChange => ({
  kind: ChangeKind.MarkPrepared,
  stage,
  text,
});
const COMPLETE: PendingChange = { kind: ChangeKind.Complete };
const DUE_CHANGE: PendingChange = { kind: ChangeKind.DueDate, dueBy: NEXT_WEEK };

const saving = (change: PendingChange, acknowledged = false): StepState => ({ kind: StepStateKind.Saving, change, acknowledged });
const failed = (change: PendingChange): StepState => ({ kind: StepStateKind.Failed, change });
const done = (reason: Exclude<DoneReason, DoneReason.Moved>): StepState => ({ kind: StepStateKind.Done, reason });
const moved = (movedTo: DateTime): StepState => ({ kind: StepStateKind.Done, reason: DoneReason.Moved, movedTo });
const OPEN: StepState = { kind: StepStateKind.Open };
const GONE: StepState = { kind: StepStateKind.Gone };

const present = (live: Action, stillDue: boolean): LiveFacts => ({ kind: LiveKind.Present, action: Some(live), stillDue });
const liveEvent = (facts: LiveFacts): StepEvent => ({ kind: StepEventKind.Live, facts });

const EVENTS = {
  confirmText: { kind: StepEventKind.Confirm, pendingText: Some("Hiring plan") },
  confirmBlank: { kind: StepEventKind.Confirm, pendingText: Some("  ") },
  bodyChange: { kind: StepEventKind.BodyChange, change: DUE_CHANGE },
  saved: { kind: StepEventKind.Saved },
  saveFailed: { kind: StepEventKind.SaveFailed },
  retry: { kind: StepEventKind.Retry },
  liveGone: liveEvent({ kind: LiveKind.Gone }),
  livePrepare: liveEvent({ kind: LiveKind.Present, action: None, stillDue: true }),
  liveStillDue: liveEvent(present(action(), true)),
  liveCompleted: liveEvent(present(action({ status: ItemStatus.Completed }), false)),
} satisfies Record<string, StepEvent>;
type EventName = keyof typeof EVENTS;
const EVENT_NAMES = Object.keys(EVENTS) as EventName[];

const ADD_TOPIC = markPrepared(PrepareStage.AddTopic, Some("Hiring plan"));
const MARK_VIEWED = markPrepared(PrepareStage.MarkViewed);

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
      confirmBlank: saving(markPrepared(PrepareStage.MarkViewed, Some("  "))),
      liveGone: GONE,
    },
    savingAddTopic: { saved: saving(MARK_VIEWED), saveFailed: failed(ADD_TOPIC), liveGone: GONE },
    savingMarkViewed: { saved: done(DoneReason.Prepared), saveFailed: failed(MARK_VIEWED), liveGone: GONE },
    done: { liveGone: GONE },
    failed: {
      confirmText: saving(ADD_TOPIC),
      confirmBlank: saving(markPrepared(PrepareStage.MarkViewed, Some("  "))),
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
  },
  listed: {
    open: {
      confirmText: saving(COMPLETE),
      confirmBlank: saving(COMPLETE),
      bodyChange: saving(DUE_CHANGE),
      liveGone: GONE,
      liveStillDue: OPEN,
      liveCompleted: done(DoneReason.Completed),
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
      liveGone: GONE,
      livePrepare: OPEN,
      liveStillDue: OPEN,
      liveCompleted: done(DoneReason.Completed),
    },
    failed: {
      confirmText: saving(COMPLETE),
      confirmBlank: saving(COMPLETE),
      bodyChange: saving(DUE_CHANGE),
      retry: saving(COMPLETE),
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
  it("adds the topic, then marks viewed, then is done", () => {
    const adding = stepTransition(PREPARE, OPEN, EVENTS.confirmText);
    expect(adding).toEqual(saving(ADD_TOPIC));
    const viewing = stepTransition(PREPARE, adding, EVENTS.saved);
    expect(viewing).toEqual(saving(MARK_VIEWED));
    expect(stepTransition(PREPARE, viewing, EVENTS.saved)).toEqual(done(DoneReason.Prepared));
  });

  it("retries the half that failed, so the topic is never added twice", () => {
    const failedState = stepTransition(PREPARE, saving(MARK_VIEWED), EVENTS.saveFailed);
    expect(failedState).toEqual(failed(MARK_VIEWED));
    expect(stepTransition(PREPARE, failedState, EVENTS.retry)).toEqual(saving(MARK_VIEWED));
  });

  it("stays open when live data reads Ready after a topic was added (Q5)", () => {
    const facts = liveFacts(PREPARE, input([S1], []));
    expect(stepTransition(PREPARE, OPEN, liveEvent(facts))).toEqual(OPEN);
  });

  it("starts done when the session was Ready at open", () => {
    const [step] = sessionSnapshot(S1, VIEWER);
    expect(initialState(step, { kind: LiveKind.Present, action: None, stillDue: true })).toEqual(done(DoneReason.Prepared));
  });
});

describe("Action step", () => {
  it("holds Saving until live data agrees, then is done", () => {
    const pending = stepTransition(ACTION, OPEN, EVENTS.confirmBlank);
    expect(pending).toEqual(saving(COMPLETE));
    const acknowledged = stepTransition(ACTION, pending, EVENTS.saved);
    expect(acknowledged).toEqual(saving(COMPLETE, true));
    expect(stepTransition(ACTION, acknowledged, liveEvent(present(action(), true)))).toBe(acknowledged);
    expect(stepTransition(ACTION, acknowledged, EVENTS.liveCompleted)).toEqual(done(DoneReason.Completed));
  });

  it("is done as Moved when the due date moved elsewhere", () => {
    const rescheduled = action({ due_by: Some(NEXT_WEEK) });
    expect(stepTransition(ACTION, OPEN, liveEvent(present(rescheduled, false)))).toEqual(
      moved(NEXT_WEEK)
    );
  });

  it("takes the done reason from the pending change while the action isn't loaded", () => {
    const facts: LiveFacts = { kind: LiveKind.Present, action: None, stillDue: false };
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

  it("reopens when live data says it's due again", () => {
    expect(stepTransition(ACTION, done(DoneReason.Completed), EVENTS.liveStillDue)).toEqual(OPEN);
  });

  it("goes Gone from Saving and stays Gone", () => {
    const gone = stepTransition(ACTION, saving(COMPLETE), EVENTS.liveGone);
    expect(gone).toEqual(GONE);
    expect(stepTransition(ACTION, gone, EVENTS.retry)).toBe(gone);
  });
});

describe("liveFacts", () => {
  it("is Gone when the session is missing", () => {
    expect(liveFacts(ACTION, input([], [action()]))).toEqual({ kind: LiveKind.Gone });
    expect(liveFacts(PREPARE, input([], []))).toEqual({ kind: LiveKind.Gone });
  });

  it("is Gone when the action is missing", () => {
    expect(liveFacts(ACTION, input([S1], []))).toEqual({ kind: LiveKind.Gone });
  });

  it("is Gone when the viewer is no longer assigned", () => {
    expect(liveFacts(ACTION, input([S1], [action({ assignee_ids: ["coachee-1"] })]))).toEqual({ kind: LiveKind.Gone });
  });

  it("is Gone when the due date was cleared", () => {
    expect(liveFacts(ACTION, input([S1], [action({ due_by: None })]))).toEqual({ kind: LiveKind.Gone });
  });

  it("reads the live action and whether it is still due", () => {
    expect(liveFacts(ACTION, input([S1], [action()]))).toEqual(present(action(), true));
    const onHold = action({ status: ItemStatus.OnHold });
    expect(liveFacts(ACTION, input([S1], [onHold]))).toEqual(present(onHold, false));
  });
});

describe("isStepDone", () => {
  it.each<[string, StepState, boolean]>([
    ["Done", done(DoneReason.Completed), true],
    ["Gone", GONE, true],
    ["Saving Complete", saving(COMPLETE), true],
    ["Saving MarkPrepared", saving(MARK_VIEWED), true],
    ["Saving Status WontDo", saving({ kind: ChangeKind.Status, status: ItemStatus.WontDo }), true],
    ["Open", OPEN, false],
    ["Failed", failed(COMPLETE), false],
    ["Saving Status InProgress", saving({ kind: ChangeKind.Status, status: ItemStatus.InProgress }), false],
    ["Saving DueDate", saving(DUE_CHANGE), false],
  ])("%s is %s", (_, state, expected) => {
    expect(isStepDone(state)).toBe(expected);
  });

  it("isStepSaving reads Saving only", () => {
    expect(isStepSaving(saving(COMPLETE))).toBe(true);
    expect(isStepSaving(failed(COMPLETE))).toBe(false);
  });
});

describe("snapshots", () => {
  it("keeps task order, ids and kinds", () => {
    const s2 = session("s2", "2026-11-21T14:00:00", { topics: None });
    const tasks: Task[] = [
      { kind: TaskKind.Prepare, id: prepareTaskId("s2"), session: s2, preparation: { kind: PreparationKind.Set } },
      { kind: TaskKind.ActionDue, id: actionTaskId("a1"), session: S1, action: action() },
    ];
    expect(snapshotSteps(tasks)).toEqual([
      {
        id: prepareTaskId("s2"),
        kind: TaskKind.Prepare,
        sessionId: "s2",
        actionId: None,
        readyAtOpen: false,
        opened: { session: s2, action: None, preparation: Some({ kind: PreparationKind.Set }) },
      },
      ACTION,
    ]);
  });

  it("marks a Ready session's Prepare step readyAtOpen, with no preparation at open", () => {
    expect(sessionSnapshot(S1, VIEWER)).toEqual([{ ...PREPARE, readyAtOpen: true, opened: { session: S1, action: None, preparation: None } }]);
  });

  it("snapshots a session that needs preparing with its preparation", () => {
    const s2 = session("s2", "2026-11-21T14:00:00", { topics: None });
    const [step] = sessionSnapshot(s2, VIEWER);
    expect(step.readyAtOpen).toBe(false);
    expect(step.opened.preparation).toEqual(Some({ kind: PreparationKind.Set }));
  });
});

describe("view model", () => {
  const SAMPLE_NOW = DateTime.fromISO("2026-08-18T14:00:00", { zone: CHICAGO });
  const OTHER = "coachee-1";
  const originalNow = Settings.now;
  beforeEach(() => {
    Settings.now = () => SAMPLE_NOW.toMillis();
  });
  afterEach(() => {
    Settings.now = originalNow;
  });

  const newTopic = (id: string) => ({
    ...defaultCoachingSessionTopic(),
    id,
    user_id: OTHER,
    created_at: local("2026-08-17T09:00:00"),
  });

  function personSession(id: string, first: string, last: string, start: string, overrides: Partial<EnrichedCoachingSession> = {}) {
    return createMockEnrichedSession({
      id,
      coaching_relationship_id: `rel-${id}`,
      date: toSessionDate(local(start)),
      topics: None,
      participants: Some(
        mockParticipants(VIEWER, OTHER, RelationshipKind.Coaching, { coachee: { first_name: first, last_name: last } })
      ),
      ...overrides,
    });
  }

  const EHAB = personSession("ehab", "Ehab", "Hassan", "2026-08-18T14:30:00", { topics: Some([newTopic("t1"), newTopic("t2")]) });
  const PRIYA = personSession("priya", "Priya", "Patel", "2026-08-18T16:30:00");
  const SARAH = personSession("sarah", "Sarah", "Lee", "2026-08-20T10:00:00");

  const dueAction = (id: string, sessionId: string, body: string) =>
    action({ id, body, coaching_session_id: sessionId, due_by: Some(local("2026-08-18T09:00:00")) });
  const A1 = dueAction("a1", "ehab", "Draft the hiring plan");
  const A2 = dueAction("a2", "ehab", "Share the Q3 roadmap");
  const A3 = dueAction("a3", "priya", "Send the offsite agenda");
  const A4 = dueAction("a4", "sarah", "Review the budget");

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
    return { sessions, actionsByRelationship: byRelationship, history: [], viewerId: VIEWER, now: SAMPLE_NOW, timezone: CHICAGO };
  }

  function statesFor(steps: DialogStep[], overrides: Record<number, StepState> = {}): Map<string, StepState> {
    return new Map(steps.map((step, index) => [step.id, overrides[index] ?? OPEN]));
  }

  const views = (overrides: Record<number, StepState> = {}, steps = STEPS, input = sampleInput()) =>
    stepViews(steps, statesFor(steps, overrides), input);

  const TODAY: DialogScope = { kind: DialogScopeKind.Window, window: TaskWindow.Today };
  const WEEK: DialogScope = { kind: DialogScopeKind.Window, window: TaskWindow.ThisWeek };
  const SESSION: DialogScope = { kind: DialogScopeKind.Session };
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

    it("is one flat row in session scope, with no rail header", () => {
      const steps = sessionSnapshot(PRIYA, VIEWER);
      const rail = railFor(SESSION, views({}, steps), steps[0].id, sampleInput(), noop);
      expect(rail).toEqual({
        kind: StepRailKind.Flat,
        steps: [{ id: steps[0].id, label: "", value: "Add topics", done: false, current: true }],
      });
      expect(railHeaderText(SESSION, 1)).toEqual(None);
    });
  });

  it("positionOf counts steps, not headers", () => {
    expect(positionOf(views(), IDS[2])).toEqual({ index: 3, total: 5 });
  });

  describe("remaining", () => {
    it.each<[string, DialogScope, Record<number, StepState>, string]>([
      ["2 done today", TODAY, { 0: DONE, 3: DONE }, "Today · 3 remaining"],
      ["all done today", TODAY, { 0: DONE, 1: DONE, 2: DONE, 3: DONE, 4: DONE }, "Today · All done"],
      ["2 done this week", WEEK, { 0: DONE, 3: DONE }, "This week · 3 remaining"],
      ["all done this week", WEEK, { 0: DONE, 1: DONE, 2: DONE, 3: DONE, 4: DONE }, "This week · All done"],
    ])("%s", (_, scope, states, text) => {
      expect(railHeaderText(scope, remainingCount(views(states)))).toEqual(Some(text));
    });
  });

  describe("nextStepAfterConfirm (Q7)", () => {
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
      expect(adjacentStep(views(), IDS[0], "prev")).toEqual(None);
      expect(adjacentStep(views(), IDS[4], "next")).toEqual(None);
    });

    it("moves across groups", () => {
      expect(adjacentStep(views(), IDS[2], "next")).toEqual(Some(IDS[3]));
      expect(adjacentStep(views(), IDS[3], "prev")).toEqual(Some(IDS[2]));
    });
  });

  describe("leadFor", () => {
    const ctx = { allDone: false, topicCount: 2, draftHasText: false };
    const viewAt = (index: number, state: StepState): StepView => views({ [index]: state })[index];
    const prepare = (state: StepState) => viewAt(3, state);
    const act = (state: StepState) => viewAt(1, state);
    const hint = (text: string): LeadView => ({ kind: LeadKind.Hint, text });
    const confirm = (kind: ConfirmKind, label: string, disabled = false): LeadView => ({ kind: LeadKind.Confirm, confirm: kind, label, disabled });
    const MARK_PREPARED = confirm(ConfirmKind.MarkPrepared, "Mark prepared");
    const MARK_COMPLETED = confirm(ConfirmKind.MarkCompleted, "Mark completed");

    it("is Close when every step is done, even on an open step", () => {
      expect(leadFor(act(OPEN), { ...ctx, allDone: true })).toEqual(confirm(ConfirmKind.Close, "Close"));
    });

    it.each([
      ["Prepare", 3],
      ["Action", 1],
    ])("%s Gone no longer needs you", (_, index) => {
      expect(leadFor(viewAt(index, GONE), ctx)).toEqual(hint("This no longer needs you."));
    });

    it.each<[string, StepState]>([
      ["Done", done(DoneReason.Prepared)],
      ["Saving", saving(MARK_VIEWED)],
    ])("Prepare %s reads Prepared.", (_, state) => {
      expect(leadFor(prepare(state), ctx)).toEqual(hint("Prepared."));
    });

    it.each<[string, StepState]>([
      ["Open", OPEN],
      ["Failed", failed(MARK_VIEWED)],
    ])("Prepare %s with topics confirms Mark prepared", (_, state) => {
      expect(leadFor(prepare(state), ctx)).toEqual(MARK_PREPARED);
    });

    it("disables Mark prepared with no topics and no draft", () => {
      expect(leadFor(prepare(OPEN), { ...ctx, topicCount: 0 })).toEqual(confirm(ConfirmKind.MarkPrepared, "Mark prepared", true));
    });

    it("enables Mark prepared with no topics but draft text (Q6)", () => {
      expect(leadFor(prepare(OPEN), { ...ctx, topicCount: 0, draftHasText: true })).toEqual(MARK_PREPARED);
    });

    it.each<[string, StepState, string]>([
      ["Completed", done(DoneReason.Completed), "Completed. Change the status to reopen it."],
      ["On hold", done(DoneReason.OnHold), "On hold. Change the status to reopen it."],
      ["Closed", done(DoneReason.Closed), "Closed. Change the status to reopen it."],
      ["Moved", moved(local("2026-08-25T09:00:00")), "Moved to Aug 25."],
    ])("Action Done %s hints exactly", (_, state, text) => {
      expect(leadFor(act(state), ctx)).toEqual(hint(text));
    });

    it.each<[string, PendingChange, string]>([
      ["Complete", COMPLETE, "Completed. Change the status to reopen it."],
      ["Status WontDo", { kind: ChangeKind.Status, status: ItemStatus.WontDo }, "Closed. Change the status to reopen it."],
      ["Status OnHold", { kind: ChangeKind.Status, status: ItemStatus.OnHold }, "On hold. Change the status to reopen it."],
    ])("Action Saving %s hints its target", (_, change, text) => {
      expect(leadFor(act(saving(change)), ctx)).toEqual(hint(text));
    });

    it.each<[string, StepState]>([
      ["Open", OPEN],
      ["Failed", failed(COMPLETE)],
      ["Saving Status InProgress", saving({ kind: ChangeKind.Status, status: ItemStatus.InProgress })],
      ["Saving DueDate", saving(DUE_CHANGE)],
    ])("Action %s confirms Mark completed", (_, state) => {
      expect(leadFor(act(state), ctx)).toEqual(MARK_COMPLETED);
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
      const steps = sessionSnapshot(ready, VIEWER);
      const [view] = views({}, steps, sampleInput([ready]));
      expect(paneTitle(view, VIEWER)).toBe("Prepare for Sarah");
      expect(railFor(SESSION, [view], steps[0].id, sampleInput([ready]), noop)).toMatchObject({
        steps: [{ value: "Review topics" }],
      });
    });

    it.each<[string, () => StepView, DialogScope, string]>([
      ["Ehab, within the hour", () => ehabPrepare, TODAY, "Today 2:30 PM · in 30 min"],
      ["Priya, over an hour away", () => priyaPrepare, TODAY, "Today 4:30 PM"],
      ["an action today", () => a1, TODAY, "For today's 2:30 PM session with Ehab"],
      ["Sarah's Prepare on Thursday", () => sarahPrepare, WEEK, "Thu 10:00 AM"],
      ["Sarah's action on Thursday", () => sarahAction, WEEK, "For Thursday's 10:00 AM session with Sarah"],
      ["an action today in week scope", () => a1, WEEK, "For today's 2:30 PM session with Ehab"],
    ])("sublines %s", (_, view, scope, text) => {
      expect(paneSubline(scope, view(), SAMPLE_NOW, CHICAGO, VIEWER)).toBe(text);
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

  it.each<[DialogScope, string]>([
    [TODAY, "Your tasks"],
    [WEEK, "Your tasks"],
    [SESSION, "Prepare"],
  ])("dialogTitle for %o", (scope, title) => {
    expect(dialogTitle(scope)).toBe(title);
  });
});
