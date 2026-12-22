import { DateTime } from "ts-luxon";
import { pendingRequest, requestIdOf } from "@/lib/move-request";
import { minutesUntil, relativeStartText, sessionStartIn, startedBy } from "@/lib/session-window";
import { calculateSessionUrgency, getSessionParticipantInfo } from "@/lib/utils/session";
import { nowLineProgress } from "@/lib/week-grid/week";
import { PreparationKind, preparationOf } from "@/lib/session-readiness";
import type { CoachingSession, EnrichedCoachingSession } from "@/types/coaching-session";
import { type Id, countOf } from "@/types/general";
import { None, type Option } from "@/types/option";
import { SessionUrgency } from "@/types/session-display";

export enum CardTense {
  Past = "past",
  Live = "live",
  Upcoming = "upcoming",
}

export enum CardFooter {
  Done = "done",
  Ready = "ready",
  Prepare = "prepare",
}

export type CardNote =
  | { kind: "relative"; text: string; pulse: boolean; topicCount: number }
  | { kind: "topics"; count: number }
  | { kind: "noTopics" }
  | { kind: "moved" };

export interface CardContext {
  viewerId: Id;
  now: DateTime;
  timezone: string;
}

export interface CardView {
  session: EnrichedCoachingSession;
  start: DateTime;
  name: string;
  tense: CardTense;
  /** Its start has passed. A Live card may still be minutes away. */
  started: boolean;
  /** How far through the session now is, while it's under way. */
  elapsed: Option<number>;
  note: CardNote;
  /** Someone has asked for a new time and is still waiting for an answer. */
  newTimeRequested: boolean;
  footer: CardFooter;
  canManage: boolean;
  /** Not ended, or started today: still open to reschedule, drag and Move. */
  editable: boolean;
  /** The other participant is still in the organization; if not, no reschedule, drag or Move. */
  schedulingOpen: boolean;
}

export interface GridCard extends CardView {
  dimmed: boolean;
  highlighted: boolean;
}

export const NO_TOPICS_YET = "No topics yet";

export function cardView(session: EnrichedCoachingSession, context: CardContext): CardView {
  const urgency = calculateSessionUrgency(session, context.now);
  const start = sessionStartIn(session.date, context.timezone);
  const tense = tenseOf(urgency);
  const topicCount = session.topics.some ? session.topics.val.length : 0;
  const participant = getSessionParticipantInfo(session, context.viewerId);
  return {
    session,
    start,
    name: participant?.participantName ?? "Unknown",
    tense,
    started: startedBy(start, context.now),
    elapsed: nowLineProgress(start, session.duration_minutes, context.now),
    note: noteOf(urgency, minutesUntil(start, context.now), topicCount),
    newTimeRequested: pendingRequest({ session, now: context.now, isCancelled: false }).some,
    footer: footerOf(urgency, session, context.viewerId),
    canManage: participant?.canSchedule ?? false,
    editable: !sessionLocked(session, context.now, context.timezone),
    schedulingOpen: participant?.schedulingOpen ?? true,
  };
}

/** Ended, and not started on today's date in the zone: only Open session and Remove remain. */
export function sessionLocked(session: CoachingSession, now: DateTime, timezone: string): boolean {
  const ended = calculateSessionUrgency(session, now) === SessionUrgency.Past;
  return ended && !sessionStartIn(session.date, timezone).hasSame(now.setZone(timezone), "day");
}

export function cardNoteText(note: CardNote): string {
  switch (note.kind) {
    case "relative":
      return `${note.text} · ${liveTopicsText(note.topicCount)}`;
    case "topics":
      return topicCountText(note.count);
    case "noTopics":
      return NO_TOPICS_YET;
    case "moved":
      return "Moved";
    default: {
      const _exhaustive: never = note;
      throw new Error(`Unhandled card note: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** A live card's topic status, flagged in the card when there are none. */
export function liveTopicsText(count: number): string {
  return count === 0 ? NO_TOPICS_YET : topicCountText(count);
}

/** Until someone asks for a new time again; the request the move closed can stay cached for a moment. */
export function markMoved(view: CardView, closedRequest: Option<Id>): CardView {
  const request = requestIdOf(view.session);
  const closed = request.some && closedRequest.some && request.val === closedRequest.val;
  if (view.newTimeRequested && !closed) return view;
  const tense = view.tense === CardTense.Live ? CardTense.Upcoming : view.tense;
  return { ...view, tense, elapsed: None, note: { kind: "moved" }, newTimeRequested: false };
}

/** A card nobody can change: no reschedule, no drag, and a menu of Open session only. */
export function readOnlyView(view: CardView): CardView {
  return { ...view, canManage: false };
}

function tenseOf(urgency: SessionUrgency): CardTense {
  switch (urgency) {
    case SessionUrgency.Past:
      return CardTense.Past;
    case SessionUrgency.Underway:
    case SessionUrgency.Imminent:
    case SessionUrgency.Soon:
      return CardTense.Live;
    case SessionUrgency.Later:
      return CardTense.Upcoming;
    default: {
      const _exhaustive: never = urgency;
      throw new Error(`Unhandled session urgency: ${_exhaustive}`);
    }
  }
}

function noteOf(urgency: SessionUrgency, minutes: number, topicCount: number): CardNote {
  switch (urgency) {
    case SessionUrgency.Underway:
      return { kind: "relative", text: "now", pulse: true, topicCount };
    case SessionUrgency.Imminent:
    case SessionUrgency.Soon:
      return { kind: "relative", text: relativeStartText(minutes), pulse: true, topicCount };
    case SessionUrgency.Later:
      return topicCount > 0 ? { kind: "topics", count: topicCount } : { kind: "noTopics" };
    case SessionUrgency.Past:
      return { kind: "topics", count: topicCount };
    default: {
      const _exhaustive: never = urgency;
      throw new Error(`Unhandled session urgency: ${_exhaustive}`);
    }
  }
}

function footerOf(urgency: SessionUrgency, session: EnrichedCoachingSession, viewerId: Id): CardFooter {
  if (urgency === SessionUrgency.Past) return CardFooter.Done;
  const preparation = preparationOf(session, viewerId);
  switch (preparation.kind) {
    case PreparationKind.Set:
    case PreparationKind.Review:
      return CardFooter.Prepare;
    case PreparationKind.Ready:
      return CardFooter.Ready;
    default: {
      const _exhaustive: never = preparation;
      throw new Error(`Unhandled preparation: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function topicCountText(count: number): string {
  if (count === 0) return "No topics";
  return countOf(count, "topic");
}
