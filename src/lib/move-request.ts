import type { DateTime } from "ts-luxon";
import { otherParticipantOf, participantOf } from "@/lib/participants";
import { RequestAction } from "@/lib/request-sending";
import { noticeText } from "@/lib/reschedule-notice";
import type { Availability } from "@/lib/schedule-draft";
import { type BusySession, dayEnd, overlapping } from "@/lib/scheduling";
import { calendarDaysUntil, overlapLine } from "@/lib/scheduling-copy";
import { sessionStartIn, shortDate, startedBy, timeOfDay, weekdayDate, weekdayTime } from "@/lib/session-window";
import type { DateWindow } from "@/types/busy-times";
import {
  canScheduleSessionsIn,
  type CoachingRelationship,
  type CoachingRelationshipWithUserNames,
  schedulingBlockedBy,
} from "@/types/coaching-relationship";
import type { CoachingSession } from "@/types/coaching-session";
import { countOf, type Id } from "@/types/general";
import { type MoveRequest, MoveRequestFailure, MoveRequestStatus } from "@/types/move-request";
import { type Option, None, Some } from "@/types/option";
import type { Participant } from "@/types/participant";

/** Whether the person being coached can ask to move a session. */
export type MoveRequestAvailability =
  | { kind: "hidden" }
  | { kind: "open" }
  | { kind: "tooLate"; startsIn: string; noticeHours: number };

export interface SessionStateInput {
  session: CoachingSession;
  now: DateTime;
  isCancelled: boolean;
}

export const MOVE_REQUEST_TITLE = "Request a new time";
const SESSION_STARTED = "This session has already started.";
export const NO_LONGER_OPEN = "This request is no longer open.";
export const COACH_BUSY = "Your coach is busy then. Choose another time.";
export const TIME_PASSED = "That time has already passed.";

const MINUTES_PER_HOUR = 60;

function startsInText(start: DateTime, now: DateTime): string {
  const minutes = Math.max(1, Math.floor(start.diff(now, "minutes").minutes));
  return minutes < MINUTES_PER_HOUR
    ? countOf(minutes, "minute")
    : countOf(Math.floor(minutes / MINUTES_PER_HOUR), "hour");
}

export function moveRequestAvailability({
  session,
  relationship,
  now,
  isCancelled,
}: SessionStateInput & { relationship: CoachingRelationship }): MoveRequestAvailability {
  const start = sessionStartIn(session.date, "utc");
  const noticeHours = relationship.reschedule_notice_hours;
  const closed = isCancelled || startedBy(start, now) || schedulingBlockedBy(relationship).some;
  if (canScheduleSessionsIn(relationship) || closed || noticeHours.none) return { kind: "hidden" };
  if (start >= now.plus({ hours: noticeHours.val })) return { kind: "open" };
  return { kind: "tooLate", startsIn: startsInText(start, now), noticeHours: noticeHours.val };
}

export function moveRequestTooLateText({
  startsIn,
  noticeHours,
}: Extract<MoveRequestAvailability, { kind: "tooLate" }>): string {
  return `Available until ${noticeText(noticeHours)} before the session starts. This session starts in ${startsIn}.`;
}

// ─── Sending ─────────────────────────────────────────────────────────

const REFUSED: Partial<Record<MoveRequestFailure, string>> = {
  [MoveRequestFailure.InsideNoticePeriod]: "It's too late to request a new time for this session.",
  [MoveRequestFailure.CoachBusy]: COACH_BUSY,
  [MoveRequestFailure.NotPending]: NO_LONGER_OPEN,
  [MoveRequestFailure.SessionStarted]: SESSION_STARTED,
  [MoveRequestFailure.RequestedStartInPast]: "Choose a time in the future.",
  [MoveRequestFailure.RequestedStartUnchanged]: "That's the session's current time.",
  [MoveRequestFailure.RequestedTimePassed]: TIME_PASSED,
};

export const FAILED_MESSAGES: Record<RequestAction, string> = {
  [RequestAction.Create]: "Couldn't send your request · Try again",
  [RequestAction.Withdraw]: "Couldn't withdraw your request · Try again",
  [RequestAction.Accept]: "Couldn't move the session · Try again",
  [RequestAction.Decline]: "Couldn't decline the request · Try again",
};

export function moveRequestFailedMessage(action: RequestAction, reason: MoveRequestFailure): string {
  return REFUSED[reason] ?? FAILED_MESSAGES[action];
}

// ─── The request dialog ──────────────────────────────────────────────

/** How far ahead the backend gives busy times. */
const BUSY_TIMES_DAYS_AHEAD = 90;

/** The month to read busy times for, and the day after it for sessions that run past its last midnight; None when all of it is past or too far ahead, which the backend refuses. */
export function busyTimesWindow(month: DateTime, now: DateTime): Option<DateWindow> {
  const from = month.startOf("month");
  const monthEnd = from.plus({ months: 1 });
  const horizon = now.toUTC().plus({ days: BUSY_TIMES_DAYS_AHEAD });
  return monthEnd > now && from < horizon ? Some({ from, to: monthEnd.plus({ days: 1 }) }) : None;
}

/** False when the busy read stops before the day ends, so its free time isn't known. */
export function dayCovered(day: DateTime, coveredTo: DateTime): boolean {
  return dayEnd(day) <= coveredTo;
}

/** Why the picked time can't be asked for. */
export function moveRequestHint(picked: Option<DateTime>, current: DateTime, now: DateTime): Option<string> {
  if (picked.none) return Some("Choose a date and time.");
  if (picked.val.toMillis() === current.toMillis()) return Some("That's the current time. Choose a new one.");
  if (picked.val <= now) return Some("That time has passed. Choose a later one.");
  return None;
}

// ─── The session's request ───────────────────────────────────────────

const isOver = ({ session, now, isCancelled }: SessionStateInput) =>
  isCancelled || startedBy(sessionStartIn(session.date, "utc"), now);

/** The session's unanswered request, until the session starts. */
export function pendingRequest(input: SessionStateInput): Option<MoveRequest> {
  const { move_request: request } = input.session;
  return request.some && request.val.status === MoveRequestStatus.Pending && !isOver(input) ? request : None;
}

export function requestIdOf({ move_request: request }: CoachingSession): Option<Id> {
  return request.some ? Some(request.val.id) : None;
}

/** What the header shows about a request; all but `toReview` are the requester's own. */
export type HeaderRequestKind = "toReview" | "waiting" | "accepted" | "declined" | "moved";

export interface HeaderRequest {
  kind: HeaderRequestKind;
  request: MoveRequest;
  /** The other person in it: the requester when it's `toReview`, whoever answers otherwise. */
  other: Participant;
  /** The time it's about, as naive UTC: the session's own once it `moved` elsewhere, the requested one otherwise. */
  start: string;
}

function headerRequestKind(status: MoveRequestStatus, own: boolean, canSchedule: boolean): Option<HeaderRequestKind> {
  switch (status) {
    case MoveRequestStatus.Pending:
      if (own) return Some("waiting");
      return canSchedule ? Some("toReview") : None;
    case MoveRequestStatus.Accepted:
      return own ? Some("accepted") : None;
    case MoveRequestStatus.Declined:
      return own ? Some("declined") : None;
    case MoveRequestStatus.Lapsed:
      return own ? Some("moved") : None;
    case MoveRequestStatus.Withdrawn:
      return None;
    default: {
      const _exhaustive: never = status;
      throw new Error(`Unhandled status: ${_exhaustive}`);
    }
  }
}

/** A request with the session it's about. */
export interface SessionMoveRequest extends HeaderRequest {
  session: CoachingSession;
  relationship: CoachingRelationshipWithUserNames;
}

interface HeaderRequestInput extends SessionStateInput {
  relationship: CoachingRelationshipWithUserNames;
  userId: Id;
}

/** The other person in a request: whoever answers the viewer's own, the requester otherwise. */
export function otherInRequest(
  relationship: CoachingRelationshipWithUserNames,
  requesterId: Id,
  userId: Id
): Option<Participant> {
  return requesterId === userId ? Some(otherParticipantOf(relationship, userId)) : participantOf(relationship, requesterId);
}

export const sameStart = (a: string, b: string) => +sessionStartIn(a, "utc") === +sessionStartIn(b, "utc");

/** The request the header shows the viewer, until the session starts. */
export function headerRequest({ userId, ...input }: HeaderRequestInput): Option<HeaderRequest> {
  const { session, relationship } = input;
  if (session.move_request.none || isOver(input)) return None;
  const request = session.move_request.val;
  const own = request.requester_id === userId;
  const kind = headerRequestKind(request.status, own, canScheduleSessionsIn(relationship));
  // The session can move again before an acceptance is seen.
  if (request.status === MoveRequestStatus.Accepted && !sameStart(request.requested_start, session.date)) return None;
  const other = otherInRequest(relationship, request.requester_id, userId);
  if (kind.none || other.none) return None;
  const start = kind.val === "moved" ? session.date : request.requested_start;
  return Some({ kind: kind.val, request, other: other.val, start });
}

/** Changes whenever there's something new to say. */
export const headerRequestKey = ({ kind, request }: HeaderRequest): string => `${kind}:${request.id}`;

/** "Thu, Jan 8 at 3:00 PM" for a naive UTC start. */
export function requestTimeText(start: string, zone: string): string {
  const time = sessionStartIn(start, zone);
  // Non-breaking, so a narrow line never leaves "PM" alone.
  return `${weekdayDate(time)} at ${timeOfDay(time).replace(" ", "\u00a0")}`;
}

/** How a message names the session: its page needs no more than "this session". */
interface SessionNames {
  /** By its current time. */
  dated: string;
  /** Beside the time it moved to. */
  plain: string;
}

const ON_ITS_PAGE: SessionNames = { dated: "this session", plain: "this session" };

/** For a message shown away from the session's page. */
const awayFromPage = (session: CoachingSession, zone: string): SessionNames => ({
  dated: `your session on ${requestTimeText(session.date, zone)}`,
  plain: "your session",
});

export function headerRequestText({ kind, other, start }: HeaderRequest, zone: string, names = ON_ITS_PAGE): string {
  const when = requestTimeText(start, zone);
  switch (kind) {
    case "toReview":
      return `${other.first_name} asked to move ${names.dated} to ${when}.`;
    case "waiting":
      return `You asked to move ${names.dated} to ${when}. Waiting for ${other.first_name}.`;
    case "accepted":
      return `${other.first_name} moved ${names.plain} to ${when}, as you asked.`;
    case "declined":
      return `${other.first_name} declined your request to move ${names.dated} to ${when}.`;
    case "moved":
      return `${other.first_name} moved ${names.plain} to ${when} instead.`;
    default: {
      const _exhaustive: never = kind;
      throw new Error(`Unhandled request: ${_exhaustive}`);
    }
  }
}

/** An answer's note goes on a line of its own; its own line breaks would make the toast too tall. */
export function withAnswerNote(text: string, note: Option<string>): string {
  return note.some ? `${text}\n"${note.val.replace(/\s+/g, " ")}"` : text;
}

/** What the header's toast says about a request. */
export const headerRequestMessage = (current: HeaderRequest, zone: string, names = ON_ITS_PAGE) => ({
  key: headerRequestKey(current),
  text: withAnswerNote(headerRequestText(current, zone, names), current.request.answer_note),
});

/** What the dashboard's toast says; closing either toast closes both. */
export const dashboardRequestMessage = (current: SessionMoveRequest, zone: string) =>
  headerRequestMessage(current, zone, awayFromPage(current.session, zone));

// ─── The Review dialog ───────────────────────────────────────────────

export const requestChangedText = (requesterFirstName: string): string => `${requesterFirstName} changed this request.`;

/** Why Review closed itself; None for a cancelled session, which the page's own banner explains. */
export function interruptionMessage(requesterFirstName: string, input: SessionStateInput): Option<string> {
  if (input.isCancelled) return None;
  if (isOver(input)) return Some(SESSION_STARTED);
  return Some(pendingRequest(input).some ? requestChangedText(requesterFirstName) : NO_LONGER_OPEN);
}

const WEEKDAY_ONLY_DAYS = 6;

/** "Thu 3:00 PM", or "Aug 20 3:00 PM" once the weekday alone could mean another week. */
export function shortStart(start: DateTime, now: DateTime): string {
  const soon = calendarDaysUntil(start, now) <= WEEKDAY_ONLY_DAYS;
  return soon ? weekdayTime(start) : `${shortDate(start)} ${timeOfDay(start)}`;
}

export const moveToLabel = (requested: DateTime, now: DateTime): string => `Move to ${shortStart(requested, now)}`;

export interface RequestedTimeInput {
  /** A session that never counts as busy, such as the one being moved. */
  exceptSessionId: Option<Id>;
  requested: DateTime;
  minutes: number;
  now: DateTime;
  /** The scheduler's own sessions. */
  busy: BusySession[];
  availability: Availability;
}

export interface RequestedTimeCheck {
  /** "info" is free or not known, and never stops an accept. */
  kind: "passed" | "busy" | "info";
  line: string;
}

/** Its line is written in `requested`'s zone. */
export function checkRequestedTime(input: RequestedTimeInput): RequestedTimeCheck {
  const { exceptSessionId, requested, minutes, now, busy, availability } = input;
  if (requested <= now) return { kind: "passed", line: "This time has passed." };
  switch (availability.kind) {
    case "loading":
      return { kind: "info", line: "Checking your calendar…" };
    case "error":
      return { kind: "info", line: "Couldn't check your calendar." };
    case "loaded": {
      const others = busy.filter(({ id }) => exceptSessionId.none || id !== exceptSessionId.val);
      const { zone } = requested;
      const [clash] = overlapping({ start: requested, minutes }, others);
      return clash
        ? { kind: "busy", line: overlapLine({ ...clash, start: clash.start.setZone(zone), end: clash.end.setZone(zone) }) }
        : { kind: "info", line: "You have no other session booked at this time." };
    }
    default: {
      const _exhaustive: never = availability;
      throw new Error(`Unhandled availability: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
