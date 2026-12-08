import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { PreparationKind } from "@/lib/session-readiness";
import { toSessionDate } from "@/lib/session-window";
import { type Task, type TaskInput, TaskKind, actionTaskId, prepareTaskId } from "@/lib/your-tasks";
import {
  ChangeKind,
  type DialogStep,
  DoneReason,
  type LiveFacts,
  LiveKind,
  type PendingChange,
  PrepareStage,
  type StepEvent,
  StepEventKind,
  type StepState,
  StepStateKind,
  initialState,
  isStepDone,
  isStepSaving,
  liveFacts,
  sessionSnapshot,
  snapshotSteps,
  stepTransition,
} from "@/lib/your-tasks-dialog-model";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { defaultCoachingSessionTopic } from "@/types/coaching-session-topic";
import { ItemStatus } from "@/types/general";
import { type Option, None, Some } from "@/types/option";
import { createMockAction, createMockEnrichedSession } from "../test-utils";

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

const PREPARE: DialogStep = { id: prepareTaskId("s1"), kind: TaskKind.Prepare, sessionId: "s1", actionId: None, readyAtOpen: false };
const ACTION: DialogStep = { id: actionTaskId("a1"), kind: TaskKind.ActionDue, sessionId: "s1", actionId: Some("a1"), readyAtOpen: false };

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
      { id: prepareTaskId("s2"), kind: TaskKind.Prepare, sessionId: "s2", actionId: None, readyAtOpen: false },
      ACTION,
    ]);
  });

  it("marks a Ready session's Prepare step readyAtOpen", () => {
    expect(sessionSnapshot(S1, VIEWER)).toEqual([{ ...PREPARE, readyAtOpen: true }]);
  });
});
