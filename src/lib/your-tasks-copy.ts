import type { DateTime } from "ts-luxon";
import { TaskWindow } from "@/lib/briefing-window";
import { type Preparation, PreparationKind } from "@/lib/session-readiness";
import { relativeStartText, shortDate, timeOfDay, weekdayDate, weekdayName, weekdayTime } from "@/lib/session-window";
import { NO_TOPICS_YET } from "@/lib/week-grid/card";
import { type TaskSessionRow, type TopicsSummary, TopicsSummaryKind } from "@/lib/your-tasks";
import { ChangeKind, type DoneStepState, DoneReason, type PendingChange } from "@/lib/your-tasks-dialog-state";
import { type Id, countOf } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

export function cardLabel(window: TaskWindow): string {
  switch (window) {
    case TaskWindow.Today:
      return "Your tasks today";
    case TaskWindow.ThisWeek:
      return "Your tasks this week";
    default: {
      const _exhaustive: never = window;
      throw new Error(`Unhandled task window: ${_exhaustive}`);
    }
  }
}

function weekDayText(sessionStarts: DateTime[]): string {
  const [first] = sessionStarts;
  const oneDay = first !== undefined && sessionStarts.every((start) => start.hasSame(first, "day"));
  return oneDay ? weekdayName(first) : "this week";
}

function sessionsText(window: TaskWindow, sessionStarts: DateTime[]): string {
  const noun = sessionStarts.length === 1 ? "session" : "sessions";
  switch (window) {
    case TaskWindow.Today:
      return `today's ${noun}`;
    case TaskWindow.ThisWeek:
      return `${weekDayText(sessionStarts)}'s ${noun}`;
    default: {
      const _exhaustive: never = window;
      throw new Error(`Unhandled task window: ${_exhaustive}`);
    }
  }
}

/** `sessionStarts` holds every window session's start, Ready ones included. None is the empty state. */
export function headline(window: TaskWindow, taskCount: number, sessionStarts: DateTime[]): Option<string> {
  if (taskCount === 0) return None;
  return Some(`${taskCount} due before ${sessionsText(window, sessionStarts)}`);
}

export function emptyTitle(window: TaskWindow): string {
  switch (window) {
    case TaskWindow.Today:
      return "Nothing due today";
    case TaskWindow.ThisWeek:
      return "Nothing else due this week";
    default: {
      const _exhaustive: never = window;
      throw new Error(`Unhandled task window: ${_exhaustive}`);
    }
  }
}

export function emptyLine(window: TaskWindow, sessionCount: number): Option<string> {
  switch (window) {
    case TaskWindow.Today:
      if (sessionCount === 0) return None;
      return Some(`You're ready for today's ${sessionCount === 1 ? "session" : "sessions"}.`);
    case TaskWindow.ThisWeek:
      return None;
    default: {
      const _exhaustive: never = window;
      throw new Error(`Unhandled task window: ${_exhaustive}`);
    }
  }
}

export function rowTime(window: TaskWindow, start: DateTime): string {
  switch (window) {
    case TaskWindow.Today:
      return timeOfDay(start);
    case TaskWindow.ThisWeek:
      return weekdayTime(start);
    default: {
      const _exhaustive: never = window;
      throw new Error(`Unhandled task window: ${_exhaustive}`);
    }
  }
}

function topicsText(topics: TopicsSummary): string {
  switch (topics.kind) {
    case TopicsSummaryKind.NoTopics:
      return NO_TOPICS_YET;
    case TopicsSummaryKind.New:
      return `Review ${countOf(topics.count, "new topic")}`;
    case TopicsSummaryKind.Ready:
      return "Topics ready";
    default: {
      const _exhaustive: never = topics;
      throw new Error(`Unhandled topics summary: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export interface SummaryPart {
  text: string;
  urgent: boolean;
  continues: boolean;
}

export function rowSummaryParts(row: TaskSessionRow): SummaryPart[] {
  const topics = { text: topicsText(row.topics), urgent: false, continues: false };
  if (row.actions.count === 0) return [topics];
  const actions = `${countOf(row.actions.count, "action")} due`;
  const urgent = row.actions.urgent;
  if (row.topics.kind === TopicsSummaryKind.New) return [topics, { text: `and ${actions}`, urgent, continues: true }];
  return [topics, { text: `Review ${actions}`, urgent, continues: false }];
}

export function moreText(count: number): string {
  return `+${countOf(count, "more session")}`;
}

export function workThroughLabel(taskCount: number): string {
  return taskCount === 1 ? "Work through it" : "Work through them";
}

export const settledSummary = "Ready";
export const settledTag = "Done";

export const yourTasksTitle = "Your tasks";
export const prepareDialogTitle = "Prepare";
export const markPreparedLabel = "Mark prepared";
export const markCompletedLabel = "Mark completed";
export const closeLabel = "Close";
export const goneHint = "This no longer needs you.";

/** "Tue, Aug 18 · 2:30 PM". */
export function personHeaderDetail(start: DateTime): string {
  return `${weekdayDate(start)} · ${timeOfDay(start)}`;
}

function windowName(window: TaskWindow): string {
  switch (window) {
    case TaskWindow.Today:
      return "Today";
    case TaskWindow.ThisWeek:
      return "This week";
    default: {
      const _exhaustive: never = window;
      throw new Error(`Unhandled task window: ${_exhaustive}`);
    }
  }
}

export function railHeaderLine(window: TaskWindow, remaining: number): string {
  return `${windowName(window)} · ${remaining === 0 ? "All done" : `${remaining} remaining`}`;
}

/** `hasTopics` decides a step that was Ready at open. */
export function prepareRowText(preparation: Preparation, hasTopics: boolean): string {
  switch (preparation.kind) {
    case PreparationKind.Ready:
      return hasTopics ? "Review topics" : "Add topics";
    case PreparationKind.Set:
      return "Add topics";
    case PreparationKind.Review:
      return `Review ${countOf(preparation.newCount, "topic")}`;
    default: {
      const _exhaustive: never = preparation;
      throw new Error(`Unhandled preparation: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export function prepareTitle(preparation: Preparation, first: string): string {
  switch (preparation.kind) {
    case PreparationKind.Ready:
      return `Prepare for ${first}`;
    case PreparationKind.Set:
      return `Add topics for ${first}`;
    case PreparationKind.Review:
      return `Review ${first}'s ${countOf(preparation.newCount, "topic")}`;
    default: {
      const _exhaustive: never = preparation;
      throw new Error(`Unhandled preparation: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** `minutesAway` is Some only within the hour. */
export function prepareSubline(start: DateTime, today: boolean, minutesAway: Option<number>): string {
  if (!today) return weekdayTime(start);
  const time = `Today ${timeOfDay(start)}`;
  return minutesAway.some ? `${time} · ${relativeStartText(minutesAway.val)}` : time;
}

export function actionSubline(start: DateTime, today: boolean, first: string): string {
  const day = today ? "today" : weekdayName(start);
  return `Due before ${day}'s ${timeOfDay(start)} session with ${first}`;
}

const REOPEN = " Change the status to reopen it.";
const ADD_YOURSELF = " Add yourself to reopen it.";

function namesText(names: string[]): string {
  return names.join(" and ");
}

/** `firstNames` are the assignees', in order. */
export function reassignedHint(firstNames: string[]): string {
  return firstNames.length === 0 ? `Nobody is assigned.${ADD_YOURSELF}` : `Reassigned to ${namesText(firstNames)}.${ADD_YOURSELF}`;
}

/** "You", "James", or "You and James"; None when nobody is assigned. */
export function assigneesText(viewerAssigned: boolean, otherFirstNames: string[]): Option<string> {
  const names = viewerAssigned ? ["You", ...otherFirstNames] : otherFirstNames;
  return names.length === 0 ? None : Some(namesText(names));
}

/** `firstNamesOf` names a Reassigned step's assignees. */
export function doneHint(state: DoneStepState, firstNamesOf: (ids: Id[]) => string[]): string {
  switch (state.reason) {
    case DoneReason.Prepared:
      return "Prepared.";
    case DoneReason.Completed:
      return `Completed.${REOPEN}`;
    case DoneReason.OnHold:
      return `On hold.${REOPEN}`;
    case DoneReason.Closed:
      return `Closed.${REOPEN}`;
    case DoneReason.Moved:
      return `Moved to ${shortDate(state.movedTo)}.`;
    case DoneReason.Reassigned:
      return reassignedHint(firstNamesOf(state.assigneeIds));
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled done state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export const topicSaveErrorMessage = "Couldn't update the topic";
export const topicAddErrorMessage = "Couldn't add the topic";

export function saveErrorMessage(change: PendingChange): string {
  switch (change.kind) {
    case ChangeKind.MarkPrepared:
      return change.text.some ? topicAddErrorMessage : "Couldn't mark this prepared";
    case ChangeKind.Status:
    case ChangeKind.Assignees:
      return "Couldn't update the action";
    case ChangeKind.DueDate:
      return "Couldn't change the due date";
    default: {
      const _exhaustive: never = change;
      throw new Error(`Unhandled change: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export const tryAgainLabel = "Try again";
export const topicsLoadErrorTitle = "Couldn't load the topics";
export const openSessionLabel = "Open session";

export function emptyTopicsText(first: string): string {
  return `No topics yet. Add what you want to cover with ${first}.`;
}

export const actionFieldLabel = {
  status: "Status",
  due: "Due",
  assignedTo: "Assigned to",
  goal: "Goal",
  from: "From",
} as const;

export const fromSessionTooltip = "Open the session this action came from";
export const changeDueLabel = "Change";
export const dueTodayText = "Today";

function calendarDaysSince(date: DateTime, now: DateTime): number {
  return Math.round(now.startOf("day").diff(date.setZone(now.zone).startOf("day"), "days").days);
}

const SINCE_DATE_AFTER_DAYS = 30;

/** Reads after the status pill: "since today", "for 11 days", or "since Aug 14", in calendar days in `now`'s zone. */
export function statusDurationText(changedAt: DateTime, now: DateTime): string {
  const days = calendarDaysSince(changedAt, now);
  if (days <= 0) return "since today";
  if (days > SINCE_DATE_AFTER_DAYS) return `since ${shortDate(changedAt.setZone(now.zone))}`;
  return `for ${countOf(days, "day")}`;
}

/** "Fri, Aug 14 · 4 days overdue", counting calendar days in `now`'s zone. */
export function overdueText(dueBy: DateTime, now: DateTime): string {
  return `${weekdayDate(dueBy.setZone(now.zone))} · ${countOf(calendarDaysSince(dueBy, now), "day")} overdue`;
}

export function fromSessionText(date: DateTime): string {
  return `Session on ${shortDate(date)}`;
}
