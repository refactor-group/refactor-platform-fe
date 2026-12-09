import type { DateTime } from "ts-luxon";
import { type StepDialogLead, type StepRail, type StepRailItem, StepRailKind, flatRail } from "@/components/ui/step-dialog";
import type { TaskWindow } from "@/lib/briefing-window";
import { otherParticipantInSession, participantName } from "@/lib/participants";
import { initialsOf } from "@/lib/people";
import { preparationOf } from "@/lib/session-readiness";
import { minutesUntil } from "@/lib/session-window";
import type { YourTasksRequest } from "@/lib/stores/your-tasks-dialog-store";
import {
  actionSubline,
  closeLabel,
  doneHint,
  goneHint,
  markCompletedLabel,
  markPreparedLabel,
  personHeaderDetail,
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
import { type Task, type TaskInput, TaskKind, prepareTaskId, sessionActionTasks, startOf } from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

export function snapshotSteps(tasks: Task[]): DialogStep[] {
  return tasks;
}

export function sessionSnapshot(session: EnrichedCoachingSession, input: TaskInput): DialogStep[] {
  const preparation = preparationOf(session, input.viewerId);
  return [{ kind: TaskKind.Prepare, id: prepareTaskId(session.id), session, preparation }, ...sessionActionTasks(session, input)];
}

/** The live session and action when present, else what the step showed at open. */
export interface StepView {
  step: DialogStep;
  state: StepState;
  session: EnrichedCoachingSession;
  action: Option<Action>;
}

export interface OwnWrite {
  relationshipId: Id;
  action: Action;
}

/** `input` plus the dialog's last write of each action the list no longer holds, e.g. one that removed the viewer. */
export function withOwnWrites(input: TaskInput, writes: ReadonlyMap<Id, OwnWrite>): TaskInput {
  if (writes.size === 0) return input;
  const actionsByRelationship = new Map(input.actionsByRelationship);
  writes.forEach(({ relationshipId, action }) => {
    const listed = actionsByRelationship.get(relationshipId) ?? [];
    if (!listed.some((candidate) => candidate.id === action.id)) actionsByRelationship.set(relationshipId, [...listed, action]);
  });
  return { ...input, actionsByRelationship };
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

/** The first names of `ids` among the session's participants, in order. */
export function firstNamesOf(session: EnrichedCoachingSession, ids: Id[]): string[] {
  const participants = session.participants.some ? session.participants.val : [];
  return ids.flatMap((id) => participants.find((p) => p.id === id)?.first_name ?? []);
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
  request: YourTasksRequest,
  views: StepView[],
  currentId: string,
  input: TaskInput,
  onSelect: (id: string) => void
): StepRail {
  switch (request.kind) {
    case "window":
      return groupedRail(request.window, views, currentId, input, onSelect);
    case "session":
      return flatRail(views.map((view) => railItem(view, currentId)));
    default: {
      const _exhaustive: never = request;
      throw new Error(`Unhandled request: ${JSON.stringify(_exhaustive)}`);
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

function remainingCount(views: StepView[]): number {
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

export function adjacentStep(views: StepView[], currentId: string, delta: 1 | -1): Option<string> {
  const view = views[indexOfStep(views, currentId) + delta];
  return view ? Some(view.step.id) : None;
}

interface LeadContext {
  allDone: boolean;
  topicCount: number;
  draftHasText: boolean;
}

interface LeadHandlers {
  confirm: () => void;
  close: () => void;
}

function hint(text: string): StepDialogLead {
  return { kind: "hint", text };
}

function confirmWith(label: string, onConfirm: () => void, disabled = false): StepDialogLead {
  return { kind: "confirm", label, disabled, pending: false, onConfirm };
}

type FirstNames = (ids: Id[]) => string[];

function prepareLead(state: StepState, ctx: LeadContext, confirm: () => void, names: FirstNames): StepDialogLead {
  switch (state.kind) {
    case StepStateKind.Done:
    case StepStateKind.Saving:
      return hint(doneHint({ kind: StepStateKind.Done, reason: DoneReason.Prepared }, names));
    case StepStateKind.Open:
    case StepStateKind.Failed:
      return confirmWith(markPreparedLabel, confirm, ctx.topicCount === 0 && !ctx.draftHasText);
    case StepStateKind.Gone:
      return hint(goneHint);
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled step state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function actionLead(state: StepState, confirm: () => void, names: FirstNames): StepDialogLead {
  switch (state.kind) {
    case StepStateKind.Done:
      return hint(doneHint(state, names));
    case StepStateKind.Saving: {
      const target = doneFromChange(state.change);
      return isStepDone(state) && target.some ? hint(doneHint(target.val, names)) : confirmWith(markCompletedLabel, confirm);
    }
    case StepStateKind.Open:
    case StepStateKind.Failed:
      return confirmWith(markCompletedLabel, confirm);
    case StepStateKind.Gone:
      return hint(goneHint);
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled step state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export function leadFor(view: StepView, ctx: LeadContext, on: LeadHandlers): StepDialogLead {
  if (ctx.allDone) return confirmWith(closeLabel, on.close);
  const names = (ids: Id[]) => firstNamesOf(view.session, ids);
  switch (view.step.kind) {
    case TaskKind.Prepare:
      return prepareLead(view.state, ctx, on.confirm, names);
    case TaskKind.ActionDue:
      return actionLead(view.state, on.confirm, names);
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

export enum RailHeaderKind {
  Text = "text",
  Person = "person",
}

export type RailHeader =
  | { kind: RailHeaderKind.Text; text: string }
  | { kind: RailHeaderKind.Person; userId: Id; initials: string; fullName: string; detail: string };

export function railHeaderOf(request: YourTasksRequest, views: StepView[], current: StepView, input: TaskInput): RailHeader {
  switch (request.kind) {
    case "window":
      return { kind: RailHeaderKind.Text, text: railHeaderLine(request.window, remainingCount(views)) };
    case "session": {
      const detail = personHeaderDetail(startOf(current.session, input.timezone));
      const person = personOf(current.session, input.viewerId);
      if (person.none) return { kind: RailHeaderKind.Text, text: detail };
      const { userId, initials, fullName } = person.val;
      return { kind: RailHeaderKind.Person, userId, initials, fullName, detail };
    }
    default: {
      const _exhaustive: never = request;
      throw new Error(`Unhandled request: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export function dialogTitle(request: YourTasksRequest): string {
  switch (request.kind) {
    case "window":
      return yourTasksTitle;
    case "session":
      return prepareDialogTitle;
    default: {
      const _exhaustive: never = request;
      throw new Error(`Unhandled request: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
