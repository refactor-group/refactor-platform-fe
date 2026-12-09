import type { DateTime } from "ts-luxon";
import { actionsDueAt, isOpenAction, isOverdue, isReviewed } from "@/lib/actions-due";
import { TaskWindow, windowRange } from "@/lib/briefing-window";
import { type Preparation, PreparationKind, preparationOf } from "@/lib/session-readiness";
import { sessionStartIn } from "@/lib/session-window";
import type { Action } from "@/types/action";
import type { CoachingSession, EnrichedCoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";

export enum TaskKind {
  Prepare = "prepare",
  ActionDue = "action_due",
}

export interface PrepareTask {
  kind: TaskKind.Prepare;
  id: string;
  session: EnrichedCoachingSession;
  preparation: Exclude<Preparation, { kind: PreparationKind.Ready }>;
}

export interface ActionDueTask {
  kind: TaskKind.ActionDue;
  id: string;
  session: EnrichedCoachingSession;
  action: Action;
}

export type Task = PrepareTask | ActionDueTask;

export interface TaskInput {
  /** The briefing's sessions: this week, plus next week up to the look-ahead. */
  sessions: EnrichedCoachingSession[];
  /** Each relationship's Due-tab actions, as the viewer sees them, by relationship id. */
  actionsByRelationship: ReadonlyMap<Id, Action[]>;
  /** Sessions to find each one's previous session in: the briefing sessions plus each relationship's last one before now. */
  history: CoachingSession[];
  viewerId: Id;
  now: DateTime;
  timezone: string;
}

export enum TopicsSummaryKind {
  NoTopics = "no_topics",
  New = "new",
  Ready = "ready",
}

export type TopicsSummary =
  | { kind: TopicsSummaryKind.NoTopics }
  | { kind: TopicsSummaryKind.New; count: number }
  | { kind: TopicsSummaryKind.Ready };

export interface TaskSessionRow {
  session: EnrichedCoachingSession;
  firstTaskId: string;
  topics: TopicsSummary;
  actions: { count: number; urgent: boolean };
}

export function prepareTaskId(sessionId: Id): string {
  return `prepare:${sessionId}`;
}

export function actionTaskId(actionId: Id): string {
  return `action:${actionId}`;
}

type Clock = Pick<TaskInput, "now" | "timezone">;

export function startOf(session: EnrichedCoachingSession, timezone: string): DateTime {
  return sessionStartIn(session.date, timezone);
}

export function windowSessions(window: TaskWindow, input: TaskInput): EnrichedCoachingSession[] {
  const { start, end } = windowRange(window, input.now, input.timezone);
  const at = (session: EnrichedCoachingSession) => startOf(session, input.timezone).toMillis();
  return input.sessions
    .filter((session) => {
      const ms = at(session);
      return ms >= start.toMillis() && ms <= end.toMillis() && ms > input.now.toMillis();
    })
    .sort((a, b) => at(a) - at(b));
}

function dueSetAt(session: CoachingSession, input: TaskInput): Action[] {
  const actions = input.actionsByRelationship.get(session.coaching_relationship_id) ?? [];
  return actionsDueAt(actions, input.history, session.id, input.timezone);
}

export function isAssignedTo(action: Action, viewerId: Id): boolean {
  return (action.assignee_ids ?? []).includes(viewerId);
}

/** Whether `action` is in `session`'s Due set. */
export function isActionDueAt(action: Action, session: EnrichedCoachingSession, input: TaskInput): boolean {
  return dueSetAt(session, input).some((due) => due.id === action.id);
}

/** Whether `task` still needs doing: every Prepare task, and an action the viewer hasn't reviewed. */
export function isUnreviewedTask(task: Task): boolean {
  return task.kind === TaskKind.Prepare || !isReviewed(task.action);
}

export function unreviewedTaskCount(tasks: Task[]): number {
  return tasks.filter(isUnreviewedTask).length;
}

function prepareTasks(session: EnrichedCoachingSession, viewerId: Id): PrepareTask[] {
  const preparation = preparationOf(session, viewerId);
  switch (preparation.kind) {
    case PreparationKind.Ready:
      return [];
    case PreparationKind.Set:
    case PreparationKind.Review:
      return [{ kind: TaskKind.Prepare, id: prepareTaskId(session.id), session, preparation }];
    default: {
      const _exhaustive: never = preparation;
      throw new Error(`Unhandled preparation: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function dueMillis(action: Action): number {
  return action.due_by.some ? action.due_by.val.toMillis() : Infinity;
}

function byDueThenCreated(a: Action, b: Action): number {
  return dueMillis(a) - dueMillis(b) || a.created_at.toMillis() - b.created_at.toMillis();
}

/** Each session's Due-set actions, oldest due first; `sessions` in start order, so the earliest session claims an action. */
function claimActions(sessions: CoachingSession[], input: TaskInput): Map<Id, Action[]> {
  const claimed = new Set<Id>();
  return new Map(
    sessions.map((session) => {
      const actions = dueSetAt(session, input)
        .filter((action) => !claimed.has(action.id))
        .sort(byDueThenCreated);
      actions.forEach((action) => claimed.add(action.id));
      return [session.id, actions];
    })
  );
}

function actionTasks(session: EnrichedCoachingSession, claims: ReadonlyMap<Id, Action[]>): ActionDueTask[] {
  return (claims.get(session.id) ?? []).map((action) => ({ kind: TaskKind.ActionDue, id: actionTaskId(action.id), session, action }));
}

export function tasksByWindow(input: TaskInput): Record<TaskWindow, Task[]> {
  const today = windowSessions(TaskWindow.Today, input);
  const thisWeek = windowSessions(TaskWindow.ThisWeek, input);
  // Today's sessions all start before this week's, so this keeps start order for claims.
  const claims = claimActions([...today, ...thisWeek], input);
  const tasksIn = (sessions: EnrichedCoachingSession[]): Task[] =>
    sessions.flatMap((session) => [...prepareTasks(session, input.viewerId), ...actionTasks(session, claims)]);
  return { [TaskWindow.Today]: tasksIn(today), [TaskWindow.ThisWeek]: tasksIn(thisWeek) };
}

/** The action tasks the cards list under `session`; `input.history` must hold its relationship's upcoming sessions before it. */
export function sessionActionTasks(session: EnrichedCoachingSession, input: TaskInput): ActionDueTask[] {
  const at = (candidate: CoachingSession) => sessionStartIn(candidate.date, input.timezone).toMillis();
  const earlier = input.history
    .filter(
      (candidate) =>
        candidate.coaching_relationship_id === session.coaching_relationship_id &&
        at(candidate) > input.now.toMillis() &&
        at(candidate) < at(session)
    )
    .sort((a, b) => at(a) - at(b));
  return actionTasks(session, claimActions([...earlier, session], input));
}

function topicsOf(tasks: Task[]): TopicsSummary {
  const prepare = tasks.find((task): task is PrepareTask => task.kind === TaskKind.Prepare);
  if (!prepare) return { kind: TopicsSummaryKind.Ready };
  switch (prepare.preparation.kind) {
    case PreparationKind.Set:
      return { kind: TopicsSummaryKind.NoTopics };
    case PreparationKind.Review:
      return { kind: TopicsSummaryKind.New, count: prepare.preparation.newCount };
    default: {
      const _exhaustive: never = prepare.preparation;
      throw new Error(`Unhandled preparation: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** Open and overdue or due today. A completed action awaiting review is never urgent. */
function isUrgent(action: Action, now: DateTime): boolean {
  if (!isOpenAction(action)) return false;
  const dueToday = action.due_by.some && action.due_by.val.setZone(now.zone).hasSame(now, "day");
  return dueToday || isOverdue(action, now);
}

function rowOf(tasks: Task[], clock: Clock): TaskSessionRow {
  const now = clock.now.setZone(clock.timezone);
  const actions = tasks.flatMap((task) => (task.kind === TaskKind.ActionDue ? [task.action] : []));
  return {
    session: tasks[0].session,
    firstTaskId: tasks[0].id,
    topics: topicsOf(tasks),
    actions: { count: actions.length, urgent: actions.some((action) => isUrgent(action, now)) },
  };
}

/** One row per session with an unreviewed task, in task order. */
export function sessionRows(tasks: Task[], clock: Clock): TaskSessionRow[] {
  const bySession = new Map<Id, Task[]>();
  tasks
    .filter(isUnreviewedTask)
    .forEach((task) => bySession.set(task.session.id, [...(bySession.get(task.session.id) ?? []), task]));
  return [...bySession.values()].map((group) => rowOf(group, clock));
}
