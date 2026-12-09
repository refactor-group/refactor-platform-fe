import type { DateTime } from "ts-luxon";
import { type StepRail, type StepRailItem, StepRailKind, flatRail } from "@/components/ui/step-dialog";
import type { TaskWindow } from "@/lib/briefing-window";
import { otherParticipantInSession, participantName } from "@/lib/participants";
import { initialsOf } from "@/lib/people";
import { preparationOf } from "@/lib/session-readiness";
import { minutesUntil } from "@/lib/session-window";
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
  type DialogStep,
  DoneReason,
  type StepState,
  StepStateKind,
  doneFromChange,
  findAction,
  isStepDone,
  stateOf,
} from "@/lib/your-tasks-dialog-state";
import { type Task, type TaskInput, TaskKind, prepareTaskId, startOf } from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

export function snapshotSteps(tasks: Task[]): DialogStep[] {
  return tasks;
}

export function sessionSnapshot(session: EnrichedCoachingSession, viewerId: Id): DialogStep[] {
  return [{ kind: TaskKind.Prepare, id: prepareTaskId(session.id), session, preparation: preparationOf(session, viewerId) }];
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
  if (step.kind === TaskKind.Prepare) return None;
  const found = findAction(input, session, step.action.id);
  return found.some ? found : Some(step.action);
}

export function stepViews(steps: DialogStep[], states: ReadonlyMap<string, StepState>, input: TaskInput): StepView[] {
  return steps.map((step) => {
    const session = input.sessions.find((candidate) => candidate.id === step.session.id) ?? step.session;
    return { step, state: stateOf(states, step.id), session, action: liveAction(step, session, input) };
  });
}

function actionBody(view: StepView): string {
  if (view.action.none) throw new Error(`Action step ${view.step.id} has no action`);
  return (view.action.val.body ?? "").trim();
}

export function topicCountOf(session: EnrichedCoachingSession): number {
  return session.topics.some ? session.topics.val.length : 0;
}

function rowText(view: StepView): string {
  const { step } = view;
  switch (step.kind) {
    case TaskKind.Prepare:
      return prepareRowText(step.preparation, topicCountOf(view.session) > 0);
    case TaskKind.ActionDue:
      return actionBody(view);
    default: {
      const _exhaustive: never = step;
      throw new Error(`Unhandled step: ${JSON.stringify(_exhaustive)}`);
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
  fullName: string;
}

/** The session's other participant. */
export function personOf(session: EnrichedCoachingSession, viewerId: Id): Option<Person> {
  const other = otherParticipantInSession(session, viewerId);
  if (other.none) return None;
  const { id, first_name, last_name } = other.val;
  return Some({ userId: id, first: first_name, initials: initialsOf(first_name, last_name), fullName: participantName(other.val) });
}

function firstNameOf(session: EnrichedCoachingSession, viewerId: Id): string {
  const person = personOf(session, viewerId);
  return person.some ? person.val.first : "";
}

function groupedRail(window: TaskWindow, views: StepView[], currentId: string, input: TaskInput, onSelect: (id: string) => void): StepRail {
  const bySession = new Map<Id, StepView[]>();
  views.forEach((view) => bySession.set(view.step.session.id, [...(bySession.get(view.step.session.id) ?? []), view]));
  const groups = [...bySession.entries()].map(([sessionId, group]) => {
    const { session } = group[0];
    const person = personOf(session, input.viewerId);
    return {
      id: sessionId,
      person: person.some ? { userId: person.val.userId, initials: person.val.initials } : { userId: sessionId, initials: "" },
      label: `${firstNameOf(session, input.viewerId)} · ${rowTime(window, startOf(session, input.timezone))}`,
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

interface LeadContext {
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
      return hintLead(doneHint({ kind: StepStateKind.Done, reason: DoneReason.Prepared }));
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
      const _exhaustive: never = view.step;
      throw new Error(`Unhandled step: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export function paneTitle(view: StepView, viewerId: Id): string {
  const { step } = view;
  switch (step.kind) {
    case TaskKind.Prepare:
      return prepareTitle(step.preparation, firstNameOf(view.session, viewerId));
    case TaskKind.ActionDue:
      return actionBody(view);
    default: {
      const _exhaustive: never = step;
      throw new Error(`Unhandled step: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

const SOON_MINUTES = 60;

export function paneSubline(view: StepView, now: DateTime, timezone: string, viewerId: Id): string {
  const start = startOf(view.session, timezone);
  const today = start.hasSame(now.setZone(timezone), "day");
  switch (view.step.kind) {
    case TaskKind.Prepare: {
      const minutes = minutesUntil(start, now);
      return prepareSubline(start, today, today && minutes <= SOON_MINUTES ? Some(minutes) : None);
    }
    case TaskKind.ActionDue:
      return actionSubline(start, today, firstNameOf(view.session, viewerId));
    default: {
      const _exhaustive: never = view.step;
      throw new Error(`Unhandled step: ${JSON.stringify(_exhaustive)}`);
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
