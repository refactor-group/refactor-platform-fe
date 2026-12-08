import type { DateTime } from "ts-luxon";
import { type StepRail, type StepRailItem, StepRailKind, flatRail } from "@/components/ui/step-dialog";
import { isOpenAction } from "@/lib/actions-due";
import type { TaskWindow } from "@/lib/briefing-window";
import { otherParticipantInSession } from "@/lib/participants";
import { initialsOf } from "@/lib/people";
import { type Preparation, PreparationKind, preparationOf } from "@/lib/session-readiness";
import { minutesUntil, sessionStartIn } from "@/lib/session-window";
import {
  actionSubline,
  closeLabel,
  doneHint,
  goneHint,
  markCompletedLabel,
  markPreparedLabel,
  prepareRowText,
  prepareSubline,
  prepareDialogTitle,
  prepareTitle,
  railHeaderLine,
  rowTime,
  yourTasksTitle,
} from "@/lib/your-tasks-copy";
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
  /** What the step showed at open, for when its live session or action is gone. */
  opened: OpenedStep;
}

export type OpenPreparation = Exclude<Preparation, { kind: PreparationKind.Ready }>;

export interface OpenedStep {
  session: EnrichedCoachingSession;
  action: Option<Action>;
  preparation: Option<OpenPreparation>;
}

function stepOf(task: Task): DialogStep {
  switch (task.kind) {
    case TaskKind.Prepare:
      return {
        id: task.id,
        kind: task.kind,
        sessionId: task.session.id,
        actionId: None,
        readyAtOpen: false,
        opened: { session: task.session, action: None, preparation: Some(task.preparation) },
      };
    case TaskKind.ActionDue:
      return {
        id: task.id,
        kind: task.kind,
        sessionId: task.session.id,
        actionId: Some(task.action.id),
        readyAtOpen: false,
        opened: { session: task.session, action: Some(task.action), preparation: None },
      };
    default: {
      const _exhaustive: never = task;
      throw new Error(`Unhandled task: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export function snapshotSteps(tasks: Task[]): DialogStep[] {
  return tasks.map(stepOf);
}

function openPreparation(preparation: Preparation): Option<OpenPreparation> {
  return preparation.kind === PreparationKind.Ready ? None : Some(preparation);
}

export function sessionSnapshot(session: EnrichedCoachingSession, viewerId: Id): DialogStep[] {
  const preparation = openPreparation(preparationOf(session, viewerId));
  return [
    {
      id: prepareTaskId(session.id),
      kind: TaskKind.Prepare,
      sessionId: session.id,
      actionId: None,
      readyAtOpen: preparation.none,
      opened: { session, action: None, preparation },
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

export type DoneStepState = Extract<StepState, { kind: StepStateKind.Done }>;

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

function done(reason: SettledReason): DoneStepState {
  return { kind: StepStateKind.Done, reason };
}

function moved(movedTo: DateTime): DoneStepState {
  return { kind: StepStateKind.Done, reason: DoneReason.Moved, movedTo };
}

function doneOf(reason: DoneReason, dueBy: Option<DateTime>): Option<DoneStepState> {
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

function doneFromChange(change: PendingChange): Option<DoneStepState> {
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

export enum DialogScopeKind {
  Window = "window",
  Session = "session",
}

export type DialogScope = { kind: DialogScopeKind.Window; window: TaskWindow } | { kind: DialogScopeKind.Session };

/** The live session and action when present, else what the step showed at open. */
export interface StepView {
  step: DialogStep;
  state: StepState;
  session: EnrichedCoachingSession;
  action: Option<Action>;
}

function liveAction(step: DialogStep, session: EnrichedCoachingSession, input: TaskInput): Option<Action> {
  const { actionId } = step;
  if (actionId.none) return None;
  const actions = input.actionsByRelationship.get(session.coaching_relationship_id) ?? [];
  const found = actions.find((candidate) => candidate.id === actionId.val);
  return found ? Some(found) : step.opened.action;
}

export function stepViews(steps: DialogStep[], states: ReadonlyMap<string, StepState>, input: TaskInput): StepView[] {
  return steps.map((step) => {
    const state = states.get(step.id);
    if (!state) throw new Error(`No state for step ${step.id}`);
    const session = input.sessions.find((candidate) => candidate.id === step.sessionId) ?? step.opened.session;
    return { step, state, session, action: liveAction(step, session, input) };
  });
}

function actionBody(view: StepView): string {
  if (view.action.none) throw new Error(`Action step ${view.step.id} has no action`);
  return (view.action.val.body ?? "").trim();
}

function hasTopics(session: EnrichedCoachingSession): boolean {
  return session.topics.some && session.topics.val.length > 0;
}

function rowText(view: StepView): string {
  switch (view.step.kind) {
    case TaskKind.Prepare:
      return prepareRowText(view.step.opened.preparation, hasTopics(view.session));
    case TaskKind.ActionDue:
      return actionBody(view);
    default: {
      const _exhaustive: never = view.step.kind;
      throw new Error(`Unhandled task kind: ${_exhaustive}`);
    }
  }
}

function railItem(view: StepView, currentId: string): StepRailItem {
  const { id } = view.step;
  return { id, label: "", value: rowText(view), done: isStepDone(view.state), current: id === currentId };
}

interface Person {
  userId: Id;
  first: string;
  initials: string;
}

function personOf(session: EnrichedCoachingSession, viewerId: Id): Person {
  const other = otherParticipantInSession(session, viewerId);
  if (other.none) return { userId: session.id, first: "", initials: "" };
  const { id, first_name, last_name } = other.val;
  return { userId: id, first: first_name, initials: initialsOf(first_name, last_name) };
}

function startOf(view: StepView, timezone: string): DateTime {
  return sessionStartIn(view.session.date, timezone);
}

function groupedRail(window: TaskWindow, views: StepView[], currentId: string, input: TaskInput, onSelect: (id: string) => void): StepRail {
  const bySession = new Map<Id, StepView[]>();
  views.forEach((view) => bySession.set(view.step.sessionId, [...(bySession.get(view.step.sessionId) ?? []), view]));
  const groups = [...bySession.entries()].map(([sessionId, group]) => {
    const { userId, first, initials } = personOf(group[0].session, input.viewerId);
    return {
      id: sessionId,
      person: { userId, initials },
      label: `${first} · ${rowTime(window, startOf(group[0], input.timezone))}`,
      steps: group.map((view) => railItem(view, currentId)),
    };
  });
  return { kind: StepRailKind.Grouped, groups, onSelect };
}

export function railFor(
  scope: DialogScope,
  views: StepView[],
  currentId: string,
  input: TaskInput,
  onSelect: (id: string) => void
): StepRail {
  switch (scope.kind) {
    case DialogScopeKind.Window:
      return groupedRail(scope.window, views, currentId, input, onSelect);
    case DialogScopeKind.Session:
      return flatRail(views.map((view) => railItem(view, currentId)));
    default: {
      const _exhaustive: never = scope;
      throw new Error(`Unhandled dialog scope: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function indexOfStep(views: StepView[], currentId: string): number {
  const index = views.findIndex((view) => view.step.id === currentId);
  if (index < 0) throw new Error(`No step ${currentId}`);
  return index;
}

/** 1-based. */
export function positionOf(views: StepView[], currentId: string): { index: number; total: number } {
  return { index: indexOfStep(views, currentId) + 1, total: views.length };
}

export function remainingCount(views: StepView[]): number {
  return views.filter((view) => !isStepDone(view.state)).length;
}

function firstNotDone(views: StepView[]): Option<string> {
  const found = views.find((view) => !isStepDone(view.state));
  return found ? Some(found.step.id) : None;
}

export function nextStepAfterConfirm(views: StepView[], currentId: string): Option<string> {
  const index = indexOfStep(views, currentId);
  const ahead = firstNotDone(views.slice(index + 1));
  return ahead.some ? ahead : firstNotDone(views.slice(0, index));
}

export function adjacentStep(views: StepView[], currentId: string, direction: "prev" | "next"): Option<string> {
  const target = indexOfStep(views, currentId) + (direction === "next" ? 1 : -1);
  const view = views[target];
  return view ? Some(view.step.id) : None;
}

export enum LeadKind {
  Confirm = "confirm",
  Hint = "hint",
}

export enum ConfirmKind {
  MarkPrepared = "mark_prepared",
  MarkCompleted = "mark_completed",
  Close = "close",
}

export type LeadView =
  | { kind: LeadKind.Confirm; confirm: ConfirmKind; label: string; disabled: boolean }
  | { kind: LeadKind.Hint; text: string };

export interface LeadContext {
  allDone: boolean;
  topicCount: number;
  draftHasText: boolean;
}

function confirmLead(confirm: ConfirmKind, label: string, disabled = false): LeadView {
  return { kind: LeadKind.Confirm, confirm, label, disabled };
}

function hintLead(text: string): LeadView {
  return { kind: LeadKind.Hint, text };
}

function prepareLead(state: StepState, ctx: LeadContext): LeadView {
  switch (state.kind) {
    case StepStateKind.Done:
    case StepStateKind.Saving:
      return hintLead(doneHint(done(DoneReason.Prepared)));
    case StepStateKind.Open:
    case StepStateKind.Failed:
      return confirmLead(ConfirmKind.MarkPrepared, markPreparedLabel, ctx.topicCount === 0 && !ctx.draftHasText);
    case StepStateKind.Gone:
      return hintLead(goneHint);
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled step state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function actionLead(state: StepState): LeadView {
  const markCompleted = confirmLead(ConfirmKind.MarkCompleted, markCompletedLabel);
  switch (state.kind) {
    case StepStateKind.Done:
      return hintLead(doneHint(state));
    case StepStateKind.Saving: {
      const target = doneFromChange(state.change);
      return isStepDone(state) && target.some ? hintLead(doneHint(target.val)) : markCompleted;
    }
    case StepStateKind.Open:
    case StepStateKind.Failed:
      return markCompleted;
    case StepStateKind.Gone:
      return hintLead(goneHint);
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled step state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export function leadFor(view: StepView, ctx: LeadContext): LeadView {
  if (ctx.allDone) return confirmLead(ConfirmKind.Close, closeLabel);
  switch (view.step.kind) {
    case TaskKind.Prepare:
      return prepareLead(view.state, ctx);
    case TaskKind.ActionDue:
      return actionLead(view.state);
    default: {
      const _exhaustive: never = view.step.kind;
      throw new Error(`Unhandled task kind: ${_exhaustive}`);
    }
  }
}

export function paneTitle(view: StepView, viewerId: Id): string {
  switch (view.step.kind) {
    case TaskKind.Prepare:
      return prepareTitle(view.step.opened.preparation, personOf(view.session, viewerId).first);
    case TaskKind.ActionDue:
      return actionBody(view);
    default: {
      const _exhaustive: never = view.step.kind;
      throw new Error(`Unhandled task kind: ${_exhaustive}`);
    }
  }
}

const SOON_MINUTES = 60;

export function paneSubline(_scope: DialogScope, view: StepView, now: DateTime, timezone: string, viewerId: Id): string {
  const start = startOf(view, timezone);
  const today = start.hasSame(now.setZone(timezone), "day");
  switch (view.step.kind) {
    case TaskKind.Prepare: {
      const minutes = minutesUntil(start, now);
      return prepareSubline(start, today, today && minutes <= SOON_MINUTES ? Some(minutes) : None);
    }
    case TaskKind.ActionDue:
      return actionSubline(start, today, personOf(view.session, viewerId).first);
    default: {
      const _exhaustive: never = view.step.kind;
      throw new Error(`Unhandled task kind: ${_exhaustive}`);
    }
  }
}

export function railHeaderText(scope: DialogScope, remaining: number): Option<string> {
  switch (scope.kind) {
    case DialogScopeKind.Window:
      return Some(railHeaderLine(scope.window, remaining));
    case DialogScopeKind.Session:
      return None;
    default: {
      const _exhaustive: never = scope;
      throw new Error(`Unhandled dialog scope: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export function dialogTitle(scope: DialogScope): string {
  switch (scope.kind) {
    case DialogScopeKind.Window:
      return yourTasksTitle;
    case DialogScopeKind.Session:
      return prepareDialogTitle;
    default: {
      const _exhaustive: never = scope;
      throw new Error(`Unhandled dialog scope: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
