import type { DateTime } from "ts-luxon";
import { isOpenAction } from "@/lib/actions-due";
import { PreparationKind, preparationOf } from "@/lib/session-readiness";
import {
  type Task,
  type TaskInput,
  TaskKind,
  isActionDueAt,
  isAssignedTo,
  prepareTaskId,
} from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { type Id, ItemStatus } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

export interface DialogStep {
  /** The task id: "prepare:{sessionId}" or "action:{actionId}". */
  id: string;
  kind: TaskKind;
  sessionId: Id;
  /** Some for action steps. */
  actionId: Option<Id>;
  /** Prepare only: the session was already Ready when the dialog opened. */
  readyAtOpen: boolean;
}

function stepOf(task: Task): DialogStep {
  switch (task.kind) {
    case TaskKind.Prepare:
      return { id: task.id, kind: task.kind, sessionId: task.session.id, actionId: None, readyAtOpen: false };
    case TaskKind.ActionDue:
      return { id: task.id, kind: task.kind, sessionId: task.session.id, actionId: Some(task.action.id), readyAtOpen: false };
    default: {
      const _exhaustive: never = task;
      throw new Error(`Unhandled task: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export function snapshotSteps(tasks: Task[]): DialogStep[] {
  return tasks.map(stepOf);
}

export function sessionSnapshot(session: EnrichedCoachingSession, viewerId: Id): DialogStep[] {
  return [
    {
      id: prepareTaskId(session.id),
      kind: TaskKind.Prepare,
      sessionId: session.id,
      actionId: None,
      readyAtOpen: preparationOf(session, viewerId).kind === PreparationKind.Ready,
    },
  ];
}

export enum LiveKind {
  Present = "present",
  Gone = "gone",
}

export type LiveFacts =
  | { kind: LiveKind.Gone }
  | { kind: LiveKind.Present; action: Option<Action>; stillDue: boolean };

const GONE: LiveFacts = { kind: LiveKind.Gone };

export function liveFacts(step: DialogStep, input: TaskInput): LiveFacts {
  const session = input.sessions.find((candidate) => candidate.id === step.sessionId);
  if (!session) return GONE;
  switch (step.kind) {
    case TaskKind.Prepare:
      return { kind: LiveKind.Present, action: None, stillDue: true };
    case TaskKind.ActionDue: {
      const actions = input.actionsByRelationship.get(session.coaching_relationship_id) ?? [];
      const { actionId } = step;
      const action = actionId.some ? actions.find((candidate) => candidate.id === actionId.val) : undefined;
      if (!action || !isAssignedTo(action, input.viewerId) || action.due_by.none) return GONE;
      return { kind: LiveKind.Present, action: Some(action), stillDue: isActionDueAt(action, session, input) };
    }
    default: {
      const _exhaustive: never = step.kind;
      throw new Error(`Unhandled task kind: ${_exhaustive}`);
    }
  }
}

export enum StepStateKind {
  Open = "open",
  Saving = "saving",
  Done = "done",
  Failed = "failed",
  Gone = "gone",
}

export enum DoneReason {
  Prepared = "prepared",
  Completed = "completed",
  OnHold = "on_hold",
  Closed = "closed",
  Moved = "moved",
}

type SettledReason = Exclude<DoneReason, DoneReason.Moved>;

export enum ChangeKind {
  MarkPrepared = "mark_prepared",
  Complete = "complete",
  Status = "status",
  DueDate = "due_date",
}

export enum PrepareStage {
  AddTopic = "add_topic",
  MarkViewed = "mark_viewed",
}

export type PendingChange =
  /** `text`: the add field's pending text. */
  | { kind: ChangeKind.MarkPrepared; stage: PrepareStage; text: Option<string> }
  | { kind: ChangeKind.Complete }
  | { kind: ChangeKind.Status; status: ItemStatus }
  | { kind: ChangeKind.DueDate; dueBy: DateTime };

export type StepState =
  | { kind: StepStateKind.Open }
  /** `acknowledged`: the request succeeded; waiting for live data to agree. */
  | { kind: StepStateKind.Saving; change: PendingChange; acknowledged: boolean }
  | { kind: StepStateKind.Done; reason: SettledReason }
  | { kind: StepStateKind.Done; reason: DoneReason.Moved; movedTo: DateTime }
  | { kind: StepStateKind.Failed; change: PendingChange }
  | { kind: StepStateKind.Gone };

export enum StepEventKind {
  Confirm = "confirm",
  BodyChange = "body_change",
  Saved = "saved",
  SaveFailed = "save_failed",
  Retry = "retry",
  Live = "live",
}

export type StepEvent =
  /** `pendingText`: the Prepare add field. */
  | { kind: StepEventKind.Confirm; pendingText: Option<string> }
  /** A status or due date changed in the body; it never advances. */
  | { kind: StepEventKind.BodyChange; change: PendingChange }
  | { kind: StepEventKind.Saved }
  | { kind: StepEventKind.SaveFailed }
  | { kind: StepEventKind.Retry }
  | { kind: StepEventKind.Live; facts: LiveFacts };

const OPEN: StepState = { kind: StepStateKind.Open };
const GONE_STATE: StepState = { kind: StepStateKind.Gone };

export function initialState(step: DialogStep, facts: LiveFacts): StepState {
  if (facts.kind === LiveKind.Gone) return GONE_STATE;
  if (step.kind === TaskKind.Prepare && step.readyAtOpen) return done(DoneReason.Prepared);
  return OPEN;
}

function done(reason: SettledReason): StepState {
  return { kind: StepStateKind.Done, reason };
}

function moved(movedTo: DateTime): StepState {
  return { kind: StepStateKind.Done, reason: DoneReason.Moved, movedTo };
}

function doneOf(reason: DoneReason, dueBy: Option<DateTime>): Option<StepState> {
  if (reason !== DoneReason.Moved) return Some(done(reason));
  return dueBy.some ? Some(moved(dueBy.val)) : None;
}

function saving(change: PendingChange): StepState {
  return { kind: StepStateKind.Saving, change, acknowledged: false };
}

export function doneReasonOf(action: Pick<Action, "status">): DoneReason {
  if (isOpenAction(action)) return DoneReason.Moved;
  switch (action.status) {
    case ItemStatus.Completed:
      return DoneReason.Completed;
    case ItemStatus.OnHold:
      return DoneReason.OnHold;
    case ItemStatus.WontDo:
      return DoneReason.Closed;
    case ItemStatus.NotStarted:
    case ItemStatus.InProgress:
      return DoneReason.Moved;
    default: {
      const _exhaustive: never = action.status;
      throw new Error(`Unhandled status: ${_exhaustive}`);
    }
  }
}

function doneFromChange(change: PendingChange): Option<StepState> {
  switch (change.kind) {
    case ChangeKind.MarkPrepared:
      return Some(done(DoneReason.Prepared));
    case ChangeKind.Complete:
      return Some(done(DoneReason.Completed));
    case ChangeKind.Status:
      return doneOf(doneReasonOf(change), None);
    case ChangeKind.DueDate:
      return Some(moved(change.dueBy));
    default: {
      const _exhaustive: never = change;
      throw new Error(`Unhandled change: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function agrees(change: PendingChange, action: Action): boolean {
  switch (change.kind) {
    case ChangeKind.MarkPrepared:
      return false;
    case ChangeKind.Complete:
      return action.status === ItemStatus.Completed;
    case ChangeKind.Status:
      return action.status === change.status;
    case ChangeKind.DueDate:
      return action.due_by.some && action.due_by.val.setZone(change.dueBy.zone).hasSame(change.dueBy, "day");
    default: {
      const _exhaustive: never = change;
      throw new Error(`Unhandled change: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function sameDone(a: StepState, b: StepState): boolean {
  if (a.kind !== StepStateKind.Done || b.kind !== StepStateKind.Done) return false;
  if (a.reason === DoneReason.Moved && b.reason === DoneReason.Moved) return a.movedTo.equals(b.movedTo);
  return a.reason === b.reason;
}

function settle(state: StepState, facts: { action: Option<Action>; stillDue: boolean }, fallback: Option<PendingChange>): StepState {
  if (facts.stillDue) return state.kind === StepStateKind.Open ? state : OPEN;
  const next = facts.action.some
    ? doneOf(doneReasonOf(facts.action.val), facts.action.val.due_by)
    : fallback.some
      ? doneFromChange(fallback.val)
      : None;
  return next.none || sameDone(state, next.val) ? state : next.val;
}

function prepareTransition(state: StepState, event: StepEvent): StepState {
  switch (event.kind) {
    case StepEventKind.Confirm: {
      if (state.kind !== StepStateKind.Open && state.kind !== StepStateKind.Failed) return state;
      const hasText = event.pendingText.some && event.pendingText.val.trim().length > 0;
      const stage = hasText ? PrepareStage.AddTopic : PrepareStage.MarkViewed;
      return saving({ kind: ChangeKind.MarkPrepared, stage, text: event.pendingText });
    }
    case StepEventKind.Saved: {
      if (state.kind !== StepStateKind.Saving || state.change.kind !== ChangeKind.MarkPrepared) return state;
      return state.change.stage === PrepareStage.AddTopic
        ? saving({ kind: ChangeKind.MarkPrepared, stage: PrepareStage.MarkViewed, text: None })
        : done(DoneReason.Prepared);
    }
    case StepEventKind.BodyChange:
    case StepEventKind.SaveFailed:
    case StepEventKind.Retry:
    case StepEventKind.Live:
      return state;
    default: {
      const _exhaustive: never = event;
      throw new Error(`Unhandled event: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function actionTransition(state: StepState, event: StepEvent): StepState {
  switch (event.kind) {
    case StepEventKind.Confirm:
      return state.kind === StepStateKind.Open || state.kind === StepStateKind.Failed
        ? saving({ kind: ChangeKind.Complete })
        : state;
    case StepEventKind.BodyChange:
      return state.kind === StepStateKind.Open || state.kind === StepStateKind.Failed || state.kind === StepStateKind.Done
        ? saving(event.change)
        : state;
    case StepEventKind.Saved:
      return state.kind === StepStateKind.Saving && !state.acknowledged ? { ...state, acknowledged: true } : state;
    case StepEventKind.Live: {
      const facts = event.facts;
      if (facts.kind !== LiveKind.Present) return state;
      if (state.kind === StepStateKind.Saving) {
        if (!state.acknowledged) return state;
        // Not loaded yet: the change itself says why it's done.
        if (facts.action.none) return settle(state, facts, Some(state.change));
        return agrees(state.change, facts.action.val) ? settle(state, facts, Some(state.change)) : state;
      }
      return state.kind === StepStateKind.Open || state.kind === StepStateKind.Done ? settle(state, facts, None) : state;
    }
    case StepEventKind.SaveFailed:
    case StepEventKind.Retry:
      return state;
    default: {
      const _exhaustive: never = event;
      throw new Error(`Unhandled event: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function sharedTransition(state: StepState, event: StepEvent): Option<StepState> {
  if (state.kind === StepStateKind.Gone) return Some(state);
  if (event.kind === StepEventKind.Live && event.facts.kind === LiveKind.Gone) return Some(GONE_STATE);
  if (event.kind === StepEventKind.SaveFailed && state.kind === StepStateKind.Saving)
    return Some({ kind: StepStateKind.Failed, change: state.change });
  if (event.kind === StepEventKind.Retry && state.kind === StepStateKind.Failed) return Some(saving(state.change));
  return None;
}

export function stepTransition(step: DialogStep, state: StepState, event: StepEvent): StepState {
  const shared = sharedTransition(state, event);
  if (shared.some) return shared.val;
  switch (step.kind) {
    case TaskKind.Prepare:
      return prepareTransition(state, event);
    case TaskKind.ActionDue:
      return actionTransition(state, event);
    default: {
      const _exhaustive: never = step.kind;
      throw new Error(`Unhandled task kind: ${_exhaustive}`);
    }
  }
}

function isDoneChange(change: PendingChange): boolean {
  switch (change.kind) {
    case ChangeKind.MarkPrepared:
    case ChangeKind.Complete:
      return true;
    case ChangeKind.Status:
      return !isOpenAction(change);
    case ChangeKind.DueDate:
      return false;
    default: {
      const _exhaustive: never = change;
      throw new Error(`Unhandled change: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export function isStepDone(state: StepState): boolean {
  switch (state.kind) {
    case StepStateKind.Done:
    case StepStateKind.Gone:
      return true;
    case StepStateKind.Saving:
      return isDoneChange(state.change);
    case StepStateKind.Open:
    case StepStateKind.Failed:
      return false;
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled step state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export function isStepSaving(state: StepState): boolean {
  return state.kind === StepStateKind.Saving;
}
