import type { DateTime } from "ts-luxon";
import { isReviewed } from "@/lib/actions-due";
import { type Preparation, PreparationKind } from "@/lib/session-readiness";
import { type TaskInput, TaskKind, isActionDueAt } from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import type { Id, ItemStatus } from "@/types/general";
import { type Option, None, Some } from "@/types/option";
import { type WireInstant, compareWireInstants } from "@/types/wire-instant";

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

export enum ChangeKind {
  MarkViewed = "mark_viewed",
  MarkReviewed = "mark_reviewed",
  Status = "status",
  DueDate = "due_date",
  Assignees = "assignees",
}

export type PendingChange =
  /** `text`: a topic to add before marking viewed. */
  | { kind: ChangeKind.MarkViewed; text: Option<string> }
  | { kind: ChangeKind.MarkReviewed; version: WireInstant }
  | { kind: ChangeKind.Status; status: ItemStatus }
  | { kind: ChangeKind.DueDate; dueBy: DateTime }
  | { kind: ChangeKind.Assignees; assigneeIds: Id[] };

export type StepState =
  | { kind: StepStateKind.Open }
  /** `base`: the action's version when the write started. `acknowledged`: the request succeeded; waiting for live data. `queued`: the latest body change, sent once this settles. */
  | { kind: StepStateKind.Saving; change: PendingChange; base: Option<WireInstant>; acknowledged: boolean; queued: Option<PendingChange> }
  | { kind: StepStateKind.Done }
  | { kind: StepStateKind.Failed; change: PendingChange; base: Option<WireInstant> }
  | { kind: StepStateKind.Gone };

export function stateOf(states: ReadonlyMap<string, StepState>, stepId: string): StepState {
  const state = states.get(stepId);
  if (!state) throw new Error(`No state for step ${stepId}`);
  return state;
}

export function findAction(input: TaskInput, session: EnrichedCoachingSession, actionId: Id): Option<Action> {
  const found = input.actionsByRelationship.get(session.coaching_relationship_id)?.find((a) => a.id === actionId);
  return found ? Some(found) : None;
}

/** An action step's live action, and whether it is still in the session's Due set. */
interface Live {
  action: Option<Action>;
  stillDue: boolean;
}

/** None when the step's session or action is gone. */
export function liveFacts(step: DialogStep, input: TaskInput): Option<Live> {
  const session = input.sessions.find((candidate) => candidate.id === step.session.id);
  if (!session) return None;
  switch (step.kind) {
    case TaskKind.Prepare:
      return Some({ action: None, stillDue: true });
    case TaskKind.ActionDue: {
      const action = findAction(input, session, step.action.id);
      if (action.none) return None;
      return Some({ action, stillDue: isActionDueAt(action.val, session, input) });
    }
    default: {
      const _exhaustive: never = step;
      throw new Error(`Unhandled step: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export enum StepEventKind {
  Confirm = "confirm",
  Review = "review",
  BodyChange = "body_change",
  Saved = "saved",
  SaveFailed = "save_failed",
  Retry = "retry",
  Live = "live",
}

export type StepEvent =
  /** `pendingText`: the Prepare add field. */
  | { kind: StepEventKind.Confirm; pendingText: string }
  | { kind: StepEventKind.Review; version: WireInstant }
  /** A status, due date or assignee change in the body, on the action at `version`; it never advances. */
  | { kind: StepEventKind.BodyChange; change: PendingChange; version: WireInstant }
  | { kind: StepEventKind.Saved }
  | { kind: StepEventKind.SaveFailed }
  | { kind: StepEventKind.Retry }
  | { kind: StepEventKind.Live; facts: Option<Live> };

const OPEN: StepState = { kind: StepStateKind.Open };
const GONE: StepState = { kind: StepStateKind.Gone };
const DONE: StepState = { kind: StepStateKind.Done };

function saving(change: PendingChange, base: Option<WireInstant>): StepState {
  return { kind: StepStateKind.Saving, change, base, acknowledged: false, queued: None };
}

export function initialState(step: DialogStep, facts: Option<Live>): StepState {
  if (facts.none) return GONE;
  switch (step.kind) {
    case TaskKind.Prepare:
      return step.preparation.kind === PreparationKind.Ready ? DONE : OPEN;
    case TaskKind.ActionDue: {
      const { action, stillDue } = facts.val;
      if (!stillDue) return GONE;
      return action.some && isReviewed(action.val) ? DONE : OPEN;
    }
    default: {
      const _exhaustive: never = step;
      throw new Error(`Unhandled step: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** A Mark reviewed is acknowledged only after its refetch; a body write waits for a version newer than its base. */
function settles(change: PendingChange, base: Option<WireInstant>, action: Action): boolean {
  if (change.kind === ChangeKind.MarkReviewed) return true;
  return base.some && compareWireInstants(action.updated_at_wire, base.val) > 0;
}

function canSave(state: StepState): boolean {
  return state.kind === StepStateKind.Open || state.kind === StepStateKind.Failed;
}

function prepareTransition(state: StepState, event: StepEvent): StepState {
  switch (event.kind) {
    case StepEventKind.Confirm: {
      if (!canSave(state)) return state;
      const text = event.pendingText.trim();
      return saving({ kind: ChangeKind.MarkViewed, text: text ? Some(text) : None }, None);
    }
    case StepEventKind.Saved:
      if (state.kind !== StepStateKind.Saving || state.change.kind !== ChangeKind.MarkViewed) return state;
      return state.change.text.some ? saving({ kind: ChangeKind.MarkViewed, text: None }, None) : DONE;
    case StepEventKind.Review:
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

/** Live data for an action step: an acknowledged write settles, reviewed or not, once the action reads newer than the write's base. */
function actionLive(state: StepState, { action, stillDue }: Live): StepState {
  switch (state.kind) {
    case StepStateKind.Saving: {
      if (!state.acknowledged || action.none || !settles(state.change, state.base, action.val)) return state;
      if (state.queued.some) return saving(state.queued.val, Some(action.val.updated_at_wire));
      if (isReviewed(action.val)) return DONE;
      // Saved without a recorded review, or overtaken by newer data.
      return stillDue ? OPEN : GONE;
    }
    case StepStateKind.Open:
      if (!stillDue) return GONE;
      return action.some && isReviewed(action.val) ? DONE : state;
    // A reviewed step stays done even if the viewer's own change moved it out of the set.
    case StepStateKind.Done:
      return action.some && !isReviewed(action.val) ? (stillDue ? OPEN : GONE) : state;
    case StepStateKind.Failed:
    case StepStateKind.Gone:
      return state;
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled step state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function actionTransition(state: StepState, event: StepEvent): StepState {
  switch (event.kind) {
    case StepEventKind.Review:
      return canSave(state) ? saving({ kind: ChangeKind.MarkReviewed, version: event.version }, Some(event.version)) : state;
    case StepEventKind.BodyChange:
      if (state.kind === StepStateKind.Saving) return { ...state, queued: Some(event.change) };
      return canSave(state) || state.kind === StepStateKind.Done ? saving(event.change, Some(event.version)) : state;
    case StepEventKind.Saved:
      return state.kind === StepStateKind.Saving && !state.acknowledged ? { ...state, acknowledged: true } : state;
    case StepEventKind.Live:
      return event.facts.some ? actionLive(state, event.facts.val) : state;
    case StepEventKind.Confirm:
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
    return Some(state.queued.some ? saving(state.queued.val, state.base) : { kind: StepStateKind.Failed, change: state.change, base: state.base });
  if (event.kind === StepEventKind.Retry && state.kind === StepStateKind.Failed) return Some(saving(state.change, state.base));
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

/** A Mark reviewed that saved but still read unreviewed at the version it sent; a later version is a concurrent change. */
export function reviewNotRecorded(before: StepState, after: StepState, live: Option<Action>): boolean {
  return (
    before.kind === StepStateKind.Saving &&
    before.change.kind === ChangeKind.MarkReviewed &&
    after.kind === StepStateKind.Open &&
    !(live.some && compareWireInstants(live.val.updated_at_wire, before.change.version) > 0)
  );
}

/** The queued body change became the one to send. */
export function queueDrained(before: StepState, after: StepState): boolean {
  return (
    before.kind === StepStateKind.Saving &&
    before.queued.some &&
    after.kind === StepStateKind.Saving &&
    after.change === before.queued.val
  );
}

/** `action` with the step's unsettled body changes applied, latest last. */
export function shownAction(action: Action, state: StepState): Action {
  if (state.kind !== StepStateKind.Saving) return action;
  const changes = state.queued.some ? [state.change, state.queued.val] : [state.change];
  return changes.reduce(withChange, action);
}

function withChange(action: Action, change: PendingChange): Action {
  switch (change.kind) {
    case ChangeKind.MarkViewed:
    case ChangeKind.MarkReviewed:
      return action;
    case ChangeKind.Status:
      return { ...action, status: change.status };
    case ChangeKind.DueDate:
      return { ...action, due_by: Some(change.dueBy) };
    case ChangeKind.Assignees:
      return { ...action, assignee_ids: change.assigneeIds };
    default: {
      const _exhaustive: never = change;
      throw new Error(`Unhandled change: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** Done or Gone: nothing left to save. */
export function isStepSettled(state: StepState): boolean {
  return state.kind === StepStateKind.Done || state.kind === StepStateKind.Gone;
}

/** Saving counts as done: the write it waits on finishes the step. */
export function isStepDone(state: StepState): boolean {
  switch (state.kind) {
    case StepStateKind.Done:
    case StepStateKind.Gone:
    case StepStateKind.Saving:
      return true;
    case StepStateKind.Open:
    case StepStateKind.Failed:
      return false;
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled step state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
