import type { DateTime } from "ts-luxon";
import { type Preparation, PreparationKind } from "@/lib/session-readiness";
import { type TaskInput, TaskKind, isActionDueAt, isAssignedTo } from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { type Id, ItemStatus } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

/** A task as it was at open. A session-scope Prepare step may already be Ready. */
export type DialogStep =
  | { kind: TaskKind.Prepare; id: string; session: EnrichedCoachingSession; preparation: Preparation }
  | { kind: TaskKind.ActionDue; id: string; session: EnrichedCoachingSession; action: Action };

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
  Reassigned = "reassigned",
}

export type SettledReason = Exclude<DoneReason, DoneReason.Moved | DoneReason.Reassigned>;
type StatusReason = Exclude<DoneReason, DoneReason.Reassigned>;

export enum ChangeKind {
  MarkPrepared = "mark_prepared",
  Status = "status",
  DueDate = "due_date",
  Assignees = "assignees",
}

export type PendingChange =
  /** `text`: a topic to add before marking viewed. */
  | { kind: ChangeKind.MarkPrepared; text: Option<string> }
  | { kind: ChangeKind.Status; status: ItemStatus }
  | { kind: ChangeKind.DueDate; dueBy: DateTime }
  | { kind: ChangeKind.Assignees; assigneeIds: Id[]; viewerId: Id };

export type StepState =
  | { kind: StepStateKind.Open }
  /** `acknowledged`: the request succeeded; waiting for live data to agree. */
  | { kind: StepStateKind.Saving; change: PendingChange; acknowledged: boolean }
  | { kind: StepStateKind.Done; reason: SettledReason }
  | { kind: StepStateKind.Done; reason: DoneReason.Moved; movedTo: DateTime }
  | { kind: StepStateKind.Done; reason: DoneReason.Reassigned; assigneeIds: Id[] }
  | { kind: StepStateKind.Failed; change: PendingChange }
  | { kind: StepStateKind.Gone };

export type DoneStepState = Extract<StepState, { kind: StepStateKind.Done }>;

export function stateOf(states: ReadonlyMap<string, StepState>, stepId: string): StepState {
  const state = states.get(stepId);
  if (!state) throw new Error(`No state for step ${stepId}`);
  return state;
}

export function findAction(input: TaskInput, session: EnrichedCoachingSession, actionId: Id): Option<Action> {
  const found = input.actionsByRelationship.get(session.coaching_relationship_id)?.find((a) => a.id === actionId);
  return found ? Some(found) : None;
}

interface Live {
  action: Option<Action>;
  stillDue: boolean;
  viewerAssigned: boolean;
}

/** None when the step's session or action is gone. */
export function liveFacts(step: DialogStep, input: TaskInput): Option<Live> {
  const session = input.sessions.find((candidate) => candidate.id === step.session.id);
  if (!session) return None;
  switch (step.kind) {
    case TaskKind.Prepare:
      return Some({ action: None, stillDue: true, viewerAssigned: true });
    case TaskKind.ActionDue: {
      const action = findAction(input, session, step.action.id);
      if (action.none || action.val.due_by.none) return None;
      const viewerAssigned = isAssignedTo(action.val, input.viewerId);
      return Some({ action, stillDue: isActionDueAt(action.val, session, input), viewerAssigned });
    }
    default: {
      const _exhaustive: never = step;
      throw new Error(`Unhandled step: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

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
  | { kind: StepEventKind.Confirm; pendingText: string }
  /** A status or due date changed in the body; it never advances. */
  | { kind: StepEventKind.BodyChange; change: PendingChange }
  | { kind: StepEventKind.Saved }
  | { kind: StepEventKind.SaveFailed }
  | { kind: StepEventKind.Retry }
  | { kind: StepEventKind.Live; facts: Option<Live> };

const OPEN: StepState = { kind: StepStateKind.Open };
const GONE: StepState = { kind: StepStateKind.Gone };

function done(reason: SettledReason): DoneStepState {
  return { kind: StepStateKind.Done, reason };
}

function moved(movedTo: DateTime): DoneStepState {
  return { kind: StepStateKind.Done, reason: DoneReason.Moved, movedTo };
}

function reassigned(assigneeIds: Id[]): DoneStepState {
  return { kind: StepStateKind.Done, reason: DoneReason.Reassigned, assigneeIds };
}

function saving(change: PendingChange): StepState {
  return { kind: StepStateKind.Saving, change, acknowledged: false };
}

export function initialState(step: DialogStep, facts: Option<Live>): StepState {
  if (facts.none) return GONE;
  if (step.kind === TaskKind.Prepare && step.preparation.kind === PreparationKind.Ready) return done(DoneReason.Prepared);
  return OPEN;
}

function doneOf(reason: StatusReason, dueBy: Option<DateTime>): Option<DoneStepState> {
  if (reason !== DoneReason.Moved) return Some(done(reason));
  return dueBy.some ? Some(moved(dueBy.val)) : None;
}

function doneReasonOf(action: Pick<Action, "status">): StatusReason {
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

export function doneFromChange(change: PendingChange): Option<DoneStepState> {
  switch (change.kind) {
    case ChangeKind.MarkPrepared:
      return Some(done(DoneReason.Prepared));
    case ChangeKind.Status:
      return doneOf(doneReasonOf(change), None);
    case ChangeKind.DueDate:
      return Some(moved(change.dueBy));
    case ChangeKind.Assignees:
      return change.assigneeIds.includes(change.viewerId) ? None : Some(reassigned(change.assigneeIds));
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
    case ChangeKind.Status:
      return action.status === change.status;
    case ChangeKind.DueDate:
      return action.due_by.some && action.due_by.val.setZone(change.dueBy.zone).hasSame(change.dueBy, "day");
    case ChangeKind.Assignees:
      return sameIds(action.assignee_ids ?? [], change.assigneeIds);
    default: {
      const _exhaustive: never = change;
      throw new Error(`Unhandled change: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function sameIds(a: Id[], b: Id[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

function sameDone(a: StepState, b: StepState): boolean {
  if (a.kind !== StepStateKind.Done || b.kind !== StepStateKind.Done) return false;
  if (a.reason === DoneReason.Moved && b.reason === DoneReason.Moved) return a.movedTo.equals(b.movedTo);
  if (a.reason === DoneReason.Reassigned && b.reason === DoneReason.Reassigned) return sameIds(a.assigneeIds, b.assigneeIds);
  return a.reason === b.reason;
}

function liveDoneOf(action: Action, viewerAssigned: boolean): Option<DoneStepState> {
  if (!viewerAssigned) return Some(reassigned(action.assignee_ids ?? []));
  return doneOf(doneReasonOf(action), action.due_by);
}

function settle(state: StepState, facts: Live, fallback: Option<PendingChange>): StepState {
  if (facts.stillDue) return state.kind === StepStateKind.Open ? state : OPEN;
  const next = facts.action.some
    ? liveDoneOf(facts.action.val, facts.viewerAssigned)
    : fallback.some
      ? doneFromChange(fallback.val)
      : None;
  return next.none || sameDone(state, next.val) ? state : next.val;
}

function canSave(state: StepState): boolean {
  return state.kind === StepStateKind.Open || state.kind === StepStateKind.Failed;
}

function prepareTransition(state: StepState, event: StepEvent): StepState {
  switch (event.kind) {
    case StepEventKind.Confirm: {
      if (!canSave(state)) return state;
      const text = event.pendingText.trim();
      return saving({ kind: ChangeKind.MarkPrepared, text: text ? Some(text) : None });
    }
    case StepEventKind.Saved:
      if (state.kind !== StepStateKind.Saving || state.change.kind !== ChangeKind.MarkPrepared) return state;
      return state.change.text.some ? saving({ kind: ChangeKind.MarkPrepared, text: None }) : done(DoneReason.Prepared);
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
      return canSave(state) ? saving({ kind: ChangeKind.Status, status: ItemStatus.Completed }) : state;
    case StepEventKind.BodyChange:
      return canSave(state) || state.kind === StepStateKind.Done ? saving(event.change) : state;
    case StepEventKind.Saved:
      return state.kind === StepStateKind.Saving && !state.acknowledged ? { ...state, acknowledged: true } : state;
    case StepEventKind.Live: {
      const { facts } = event;
      if (facts.none) return state;
      if (state.kind === StepStateKind.Saving) {
        if (!state.acknowledged) return state;
        // Not loaded yet: the change itself says why it's done.
        if (facts.val.action.none) return settle(state, facts.val, Some(state.change));
        return agrees(state.change, facts.val.action.val) ? settle(state, facts.val, Some(state.change)) : state;
      }
      return state.kind === StepStateKind.Open || state.kind === StepStateKind.Done ? settle(state, facts.val, None) : state;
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
  if (event.kind === StepEventKind.Live && event.facts.none) return Some(GONE);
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
      const _exhaustive: never = step;
      throw new Error(`Unhandled step: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function isDoneChange(change: PendingChange): boolean {
  const target = doneFromChange(change);
  return target.some && target.val.reason !== DoneReason.Moved;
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
