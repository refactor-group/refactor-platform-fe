import type { DateTime } from "ts-luxon";
import {
  COACH_BUSY,
  FAILED_MESSAGES,
  NO_LONGER_OPEN,
  otherInRequest,
  requestChangedText,
  requestTimeText,
  sameStart,
  TIME_PASSED,
  withAnswerNote,
} from "@/lib/move-request";
import { otherParticipantOf } from "@/lib/participants";
import { RequestAction } from "@/lib/request-sending";
import { noticeText } from "@/lib/reschedule-notice";
import { sessionStartIn, startedBy } from "@/lib/session-window";
import {
  canScheduleSessionsIn,
  type CoachingRelationship,
  type CoachingRelationshipWithUserNames,
  RelationshipKind,
  schedulingBlockedBy,
  sortRelationshipsByParticipantName,
  viewerOf,
} from "@/types/coaching-relationship";
import {
  type CoachingSessionRequest,
  CoachingSessionRequestFailure,
  CoachingSessionRequestStatus,
} from "@/types/coaching-session-request";
import { countOf, type Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";
import type { Participant } from "@/types/participant";
import { RelationshipRole } from "@/types/relationship-role";

// ─── Asking ──────────────────────────────────────────────────────────

/** Whether the viewer is coached here and leaves scheduling to their coach. */
function asksForSessionsIn(relationship: CoachingRelationship): boolean {
  const viewer = viewerOf(relationship);
  return (
    relationship.kind === RelationshipKind.Coaching &&
    viewer.some &&
    viewer.val.role === RelationshipRole.Coachee &&
    !viewer.val.can_schedule_sessions &&
    schedulingBlockedBy(relationship).none
  );
}

/** A coach the viewer can ask for a new session, and what that coach allows. */
export interface RequestableCoach {
  relationshipId: Id;
  coach: Participant;
  /** How long the session would be. */
  minutes: number;
  noticeHours: number;
}

/** In name order. An older backend sends no notice period or default length, and can't be asked. */
export function requestableCoaches(
  relationships: readonly CoachingRelationshipWithUserNames[],
  userId: Id
): RequestableCoach[] {
  return sortRelationshipsByParticipantName(relationships.filter(asksForSessionsIn), userId).flatMap((r) => {
    const { reschedule_notice_hours: notice, default_coaching_session_duration_minutes: minutes } = r;
    if (notice.none || minutes.none) return [];
    return [{ relationshipId: r.id, coach: otherParticipantOf(r, userId), minutes: minutes.val, noticeHours: notice.val }];
  });
}

export function earliestRequestStart(noticeHours: number, now: DateTime): DateTime {
  return now.plus({ hours: noticeHours });
}

/** Why the picked time can't be asked for. */
export function sessionRequestHint(picked: Option<DateTime>, noticeHours: number, now: DateTime): Option<string> {
  if (picked.none) return Some("Choose a date and time.");
  if (startedBy(picked.val, now)) return Some("That time has passed. Choose a later one.");
  if (picked.val < earliestRequestStart(noticeHours, now)) {
    return Some(`Choose a time at least ${noticeText(noticeHours)} from now.`);
  }
  return None;
}

const REFUSED: Partial<Record<CoachingSessionRequestFailure, string>> = {
  [CoachingSessionRequestFailure.InsideNoticePeriod]: "That time is too soon. Choose a later one.",
  [CoachingSessionRequestFailure.CoachBusy]: COACH_BUSY,
  [CoachingSessionRequestFailure.NotPending]: NO_LONGER_OPEN,
  [CoachingSessionRequestFailure.RequestedStartInPast]: "Choose a time in the future.",
  [CoachingSessionRequestFailure.RequestedTimePassed]: TIME_PASSED,
};

export function coachingSessionRequestFailedMessage(
  action: RequestAction,
  reason: CoachingSessionRequestFailure
): string {
  const failed = action === RequestAction.Accept ? "Couldn't schedule the session · Try again" : FAILED_MESSAGES[action];
  return REFUSED[reason] ?? failed;
}

// ─── Showing ─────────────────────────────────────────────────────────

const requestedTimePassed = (request: CoachingSessionRequest, now: DateTime) =>
  startedBy(sessionStartIn(request.requested_start, "utc"), now);

const isOpen = (request: CoachingSessionRequest, now: DateTime) =>
  request.status === CoachingSessionRequestStatus.Pending && !requestedTimePassed(request, now);

const byAge = (a: CoachingSessionRequest, b: CoachingSessionRequest) =>
  a.created_at.toMillis() - b.created_at.toMillis();

/** Whether it still waits for an answer and someone other than `userId` asked. */
export const isOpenFromAnother = (request: CoachingSessionRequest, userId: Id, now: DateTime): boolean =>
  isOpen(request, now) && request.requester_id !== userId;

/** The unanswered requests whose time is still ahead, oldest first. */
export function openRequests(requests: readonly CoachingSessionRequest[], now: DateTime): CoachingSessionRequest[] {
  return requests.filter((r) => isOpen(r, now)).sort(byAge);
}

type UnansweredKind = "toReview" | "waiting";

/** All but `toReview` are the requester's own. */
type ShownCoachingSessionRequestKind = UnansweredKind | "accepted" | "declined" | "scheduledInstead";

export interface ShownCoachingSessionRequest {
  kind: ShownCoachingSessionRequestKind;
  request: CoachingSessionRequest;
  /** The requester when it's `toReview`, whoever answers otherwise. */
  other: Participant;
}

export interface UnansweredSessionRequest extends ShownCoachingSessionRequest {
  kind: UnansweredKind;
}

interface ShownRequestInput {
  request: CoachingSessionRequest;
  relationship: CoachingRelationshipWithUserNames;
  userId: Id;
  now: DateTime;
}

function shownKind({ request, relationship, userId, now }: ShownRequestInput): Option<ShownCoachingSessionRequestKind> {
  const own = request.requester_id === userId;
  switch (request.status) {
    case CoachingSessionRequestStatus.Pending:
      if (requestedTimePassed(request, now)) return None;
      if (own) return Some("waiting");
      return canScheduleSessionsIn(relationship) ? Some("toReview") : None;
    case CoachingSessionRequestStatus.Accepted:
      return own ? Some("accepted") : None;
    case CoachingSessionRequestStatus.Declined:
      return own ? Some("declined") : None;
    case CoachingSessionRequestStatus.Lapsed:
      return own ? Some("scheduledInstead") : None;
    case CoachingSessionRequestStatus.Withdrawn:
      return None;
    default: {
      const _exhaustive: never = request.status;
      throw new Error(`Unhandled status: ${_exhaustive}`);
    }
  }
}

/** What a request is to the viewer; None when there's nothing to show them. */
export function shownCoachingSessionRequest(input: ShownRequestInput): Option<ShownCoachingSessionRequest> {
  const { request, relationship, userId } = input;
  const kind = shownKind(input);
  const other = otherInRequest(relationship, request.requester_id, userId);
  return kind.some && other.some ? Some({ kind: kind.val, request, other: other.val }) : None;
}

/** `sessionStart` is the naive UTC start of the session that came of it, when known; unanswered and declined ones ignore it. */
export function coachingSessionRequestText(
  { kind, request, other }: ShownCoachingSessionRequest,
  zone: string,
  sessionStart: Option<string>
): string {
  const name = other.first_name;
  const when = requestTimeText(request.requested_start, zone);
  const instead = (start: string) => `${name} scheduled a session for ${requestTimeText(start, zone)} instead.`;
  switch (kind) {
    case "toReview":
      return `${name} asked for a session on ${when}.`;
    case "waiting":
      return `You asked for a session on ${when}. Waiting for ${name}.`;
    case "accepted":
      return sessionStart.some && !sameStart(sessionStart.val, request.requested_start)
        ? instead(sessionStart.val)
        : `${name} scheduled your session for ${when}, as you asked.`;
    case "declined":
      return `${name} declined your request for a session on ${when}.`;
    case "scheduledInstead":
      return sessionStart.some ? instead(sessionStart.val) : `${name} scheduled a session at another time instead.`;
    default: {
      const _exhaustive: never = kind;
      throw new Error(`Unhandled request: ${_exhaustive}`);
    }
  }
}

export const isUnanswered = (shown: ShownCoachingSessionRequest): shown is UnansweredSessionRequest =>
  shown.kind === "toReview" || shown.kind === "waiting";

/** Whether it tells the requester what became of their request. */
export const isAnswer = (shown: ShownCoachingSessionRequest): boolean => !isUnanswered(shown);

/** The ones waiting for the viewer's answer, oldest first. */
export const requestsToReview = (shown: readonly ShownCoachingSessionRequest[]): ShownCoachingSessionRequest[] =>
  shown.filter(({ kind }) => kind === "toReview").sort((a, b) => byAge(a.request, b.request));

/** What the dashboard's toast says about the requests waiting for the viewer's answer. */
export function toReviewMessage(
  toReview: readonly ShownCoachingSessionRequest[],
  zone: string
): Option<{ key: string; text: string }> {
  if (toReview.length === 0) return None;
  const ids = toReview.map(({ request }) => request.id).sort();
  return Some({
    key: `session-requests:${ids.join()}`,
    text:
      toReview.length === 1
        ? coachingSessionRequestText(toReview[0], zone, None)
        : `${countOf(toReview.length, "session request")} are waiting.`,
  });
}

/** What the dashboard's toast says about an answer. */
export const answerMessage = (shown: ShownCoachingSessionRequest, zone: string, sessionStart: Option<string>) => ({
  key: `session-request:${shown.kind}:${shown.request.id}`,
  text: withAnswerNote(coachingSessionRequestText(shown, zone, sessionStart), shown.request.answer_note),
});

// ─── The Review dialog ───────────────────────────────────────────────

/** Why Review closed itself. `toReview` is what still waits for the viewer's answer. */
export function sessionRequestInterruption(
  { request, other }: ShownCoachingSessionRequest,
  toReview: readonly ShownCoachingSessionRequest[],
  now: DateTime
): string {
  const replaced = toReview.some((r) => r.request.coaching_relationship_id === request.coaching_relationship_id);
  if (replaced) return requestChangedText(other.first_name);
  return requestedTimePassed(request, now) ? TIME_PASSED : NO_LONGER_OPEN;
}
