import type { DateTime } from "ts-luxon";
import { participantOf } from "@/lib/participants";
import type { Availability } from "@/lib/schedule-draft";
import { type BusySession, dayEnd, overlapping } from "@/lib/scheduling";
import { calendarDaysUntil, overlapLine } from "@/lib/scheduling-copy";
import { sessionStartIn, shortDate, startedBy, timeOfDay, weekdayDate, weekdayTime } from "@/lib/session-window";
import type { DateWindow } from "@/types/busy-times";
import { canScheduleSessionsIn, type CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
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

interface MoveRequestInput {
  start: DateTime;
  now: DateTime;
  /** How long before the start a request must be made; None when it isn't known. */
  noticeHours: Option<number>;
  canSchedule: boolean;
  schedulingOpen: boolean;
  hasStarted: boolean;
  isCancelled: boolean;
}

export const MOVE_REQUEST_TITLE = "Request a new time";
export const MOVE_REQUEST_NOTE_LIMIT = 500;
const SESSION_STARTED = "This session has already started.";
const NO_LONGER_OPEN = "This request is no longer open.";

const MINUTES_PER_HOUR = 60;

function startsInText(start: DateTime, now: DateTime): string {
  const minutes = Math.max(1, Math.floor(start.diff(now, "minutes").minutes));
  return minutes < MINUTES_PER_HOUR
    ? countOf(minutes, "minute")
    : countOf(Math.floor(minutes / MINUTES_PER_HOUR), "hour");
}

export function moveRequestAvailability(input: MoveRequestInput): MoveRequestAvailability {
  const { start, now, noticeHours, canSchedule, schedulingOpen, hasStarted, isCancelled } = input;
  if (canSchedule || !schedulingOpen || hasStarted || isCancelled || noticeHours.none) return { kind: "hidden" };
  if (start >= now.plus({ hours: noticeHours.val })) return { kind: "open" };
  return { kind: "tooLate", startsIn: startsInText(start, now), noticeHours: noticeHours.val };
}

export function moveRequestTooLateText({
  startsIn,
  noticeHours,
}: Extract<MoveRequestAvailability, { kind: "tooLate" }>): string {
  return `Available until ${countOf(noticeHours, "hour")} before the session starts. This session starts in ${startsIn}.`;
}

// ─── Sending ─────────────────────────────────────────────────────────

/** What can be sent about a request. */
export enum MoveRequestAction {
  Create = "create",
  Withdraw = "withdraw",
  Accept = "accept",
  Decline = "decline",
}

const REFUSED: Partial<Record<MoveRequestFailure, string>> = {
  [MoveRequestFailure.InsideNoticePeriod]: "It's too late to request a new time for this session.",
  [MoveRequestFailure.NotPending]: NO_LONGER_OPEN,
  [MoveRequestFailure.SessionStarted]: SESSION_STARTED,
  [MoveRequestFailure.RequestedStartInPast]: "Pick a time in the future.",
  [MoveRequestFailure.RequestedStartUnchanged]: "That's the session's current time.",
  [MoveRequestFailure.RequestedTimePassed]: "That time has already passed.",
};

const FAILED: Record<MoveRequestAction, string> = {
  [MoveRequestAction.Create]: "Couldn't send your request · Try again",
  [MoveRequestAction.Withdraw]: "Couldn't withdraw your request · Try again",
  [MoveRequestAction.Accept]: "Couldn't move the session · Try again",
  [MoveRequestAction.Decline]: "Couldn't decline the request · Try again",
};

export function failedMessage(action: MoveRequestAction, reason: MoveRequestFailure): string {
  return REFUSED[reason] ?? FAILED[action];
}

// ─── The request dialog ──────────────────────────────────────────────

/** How far ahead the backend gives busy times. */
const BUSY_TIMES_DAYS_AHEAD = 90;

/** The month to read busy times for; None when all of it is past or too far ahead, which the backend refuses. */
export function busyTimesWindow(month: DateTime, now: DateTime): Option<DateWindow> {
  const from = month.startOf("month");
  const to = from.plus({ months: 1 });
  const horizon = now.toUTC().plus({ days: BUSY_TIMES_DAYS_AHEAD });
  return to > now && from < horizon ? Some({ from, to }) : None;
}

/** False when the busy read stops before the day ends, so its free time isn't known. */
export function dayCovered(day: DateTime, coveredTo: Option<DateTime>): boolean {
  return coveredTo.some && dayEnd(day) <= coveredTo.val;
}

/** Why the picked time can't be asked for. */
export function moveRequestHint(picked: Option<DateTime>, current: DateTime, now: DateTime): Option<string> {
  if (picked.none) return Some("Pick a date and time.");
  if (picked.val.toMillis() === current.toMillis()) return Some("That's the current time. Pick a new one.");
  if (picked.val <= now) return Some("That time has passed. Pick a later one.");
  return None;
}

// ─── While a request is open ─────────────────────────────────────────

interface PendingRequestInput {
  session: CoachingSession;
  now: DateTime;
  isCancelled: boolean;
}

/** The session's unanswered request, until the session starts. */
export function pendingRequest({ session, now, isCancelled }: PendingRequestInput): Option<MoveRequest> {
  const { move_request: request } = session;
  if (request.none || request.val.status !== MoveRequestStatus.Pending) return None;
  const over = isCancelled || startedBy(sessionStartIn(session.date, "utc"), now);
  return over ? None : request;
}

export function requestIdOf({ move_request: request }: CoachingSession): Option<Id> {
  return request.some ? Some(request.val.id) : None;
}

interface OwnRequestInput extends PendingRequestInput {
  userId: Id;
}

export function ownPendingRequest({ userId, ...input }: OwnRequestInput): Option<MoveRequest> {
  const request = pendingRequest(input);
  return request.some && request.val.requester_id === userId ? request : None;
}

export interface RequestToReview {
  request: MoveRequest;
  requester: Participant;
}

/** Someone else's unanswered request, for a viewer who may schedule. */
export function requestToReview({
  relationship,
  userId,
  ...input
}: OwnRequestInput & { relationship: CoachingRelationshipWithUserNames }): Option<RequestToReview> {
  const request = pendingRequest(input);
  if (request.none || request.val.requester_id === userId || !canScheduleSessionsIn(relationship)) return None;
  const requester = participantOf(relationship, request.val.requester_id);
  return requester.some ? Some({ request: request.val, requester: requester.val }) : None;
}

/** "James asked to move this to Thu, Aug 20 at 3:00 PM"; `asker` is "You" for the requester. */
export function askedToMoveLine(asker: string, requested: DateTime): string {
  // Non-breaking, so a narrow line never leaves "PM" alone.
  const time = timeOfDay(requested).replace(" ", "\u00a0");
  return `${asker} asked to move this to ${weekdayDate(requested)} at ${time}`;
}

// ─── Once it's declined ──────────────────────────────────────────────

/** The viewer's declined request that they haven't seen yet; the backend stops sending it once they have. */
export function ownDeclinedRequest({ move_request: request }: CoachingSession, userId: Id): Option<MoveRequest> {
  const declined = request.some && request.val.status === MoveRequestStatus.Declined;
  return declined && request.val.requester_id === userId ? request : None;
}

export function declinedMessage(coachFirstName: string, requested: DateTime): string {
  return `${coachFirstName} declined your request to move this session to ${weekdayDate(requested)} at ${timeOfDay(requested)}.`;
}

// ─── The Review dialog ───────────────────────────────────────────────

/** Why Review closed itself; None for a cancelled session, which the page's own banner explains. */
export function interruptionMessage(requesterFirstName: string, input: PendingRequestInput): Option<string> {
  if (input.isCancelled) return None;
  if (startedBy(sessionStartIn(input.session.date, "utc"), input.now)) return Some(SESSION_STARTED);
  return Some(pendingRequest(input).some ? `${requesterFirstName} changed this request.` : NO_LONGER_OPEN);
}

const WEEKDAY_ONLY_DAYS = 6;

/** "Move to Thu 3:00 PM", or "Move to Aug 20 3:00 PM" once the weekday alone could mean another week. */
export function moveToLabel(requested: DateTime, now: DateTime): string {
  const soon = calendarDaysUntil(requested, now) <= WEEKDAY_ONLY_DAYS;
  return `Move to ${soon ? weekdayTime(requested) : `${shortDate(requested)} ${timeOfDay(requested)}`}`;
}

export interface RequestedTimeInput {
  /** The session being moved, which never counts as busy. */
  sessionId: Id;
  requested: DateTime;
  minutes: number;
  now: DateTime;
  /** The scheduler's own sessions. */
  busy: BusySession[];
  availability: Availability;
}

interface RequestedTimeCheck {
  /** "info" is free or not known, and never stops the move. */
  kind: "passed" | "busy" | "info";
  line: string;
}

/** Its line is written in `requested`'s zone. */
export function checkRequestedTime(input: RequestedTimeInput): RequestedTimeCheck {
  const { sessionId, requested, minutes, now, busy, availability } = input;
  if (requested <= now) return { kind: "passed", line: "This time has passed." };
  switch (availability.kind) {
    case "loading":
      return { kind: "info", line: "Checking your calendar…" };
    case "error":
      return { kind: "info", line: "Couldn't check your calendar." };
    case "loaded": {
      const others = busy.filter((session) => session.id !== sessionId);
      const { zone } = requested;
      const [clash] = overlapping({ start: requested, minutes }, others);
      return clash
        ? { kind: "busy", line: overlapLine({ ...clash, start: clash.start.setZone(zone), end: clash.end.setZone(zone) }) }
        : { kind: "info", line: "Nothing else is booked at this time." };
    }
    default: {
      const _exhaustive: never = availability;
      throw new Error(`Unhandled availability: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
