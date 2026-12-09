import type { DateTime } from "ts-luxon";
import { TaskWindow } from "@/lib/briefing-window";
import { timeOfDay, weekdayName, weekdayTime } from "@/lib/session-window";
import { NO_TOPICS_YET } from "@/lib/week-grid/card";
import { type TaskSessionRow, type TopicsSummary, TopicsSummaryKind } from "@/lib/your-tasks";
import { countOf } from "@/types/general";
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
