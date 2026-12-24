import { DateTime } from "ts-luxon";
import { knownReasonOf } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import { optionalText } from "@/types/move-request";
import { type Option, None, Some, unwrapOr } from "@/types/option";

export enum CoachingSessionRequestStatus {
  Pending = "pending",
  Accepted = "accepted",
  Declined = "declined",
  Withdrawn = "withdrawn",
  /** The coach scheduled a session at another time instead. */
  Lapsed = "lapsed",
}

/** A coachee's request for a new session. */
export interface CoachingSessionRequest {
  id: Id;
  coaching_relationship_id: Id;
  organization_id: Id;
  requester_id: Id;
  /** Naive UTC, like a session's `date`. */
  requested_start: string;
  duration_minutes: number;
  note: Option<string>;
  /** The coach's message with a decline. */
  answer_note: Option<string>;
  status: CoachingSessionRequestStatus;
  /** The session that came of it, at the requested time or, once lapsed, another. None once it's canceled. */
  coaching_session_id: Option<Id>;
  created_at: DateTime;
}

/** Body of a new request. */
export interface NewCoachingSessionRequest {
  coaching_relationship_id: Id;
  requested_start: string;
  note?: string;
  /** The caller's pending request this one takes the place of. */
  replaces_request_id?: Id;
}

/** Why the backend refused; values match an error body's `details.reason`. */
export enum CoachingSessionRequestFailure {
  InsideNoticePeriod = "inside_notice_period",
  CoachBusy = "coach_busy",
  NotPending = "session_request_not_pending",
  RequestedStartInPast = "requested_start_in_past",
  RequestedTimePassed = "requested_time_passed",
  ParticipantNotAMember = "participant_not_a_member",
  Invalid = "invalid_session_request",
  Other = "other",
}

/** None for a missing, null or unreadable request. */
export function parseCoachingSessionRequest(raw: unknown): Option<CoachingSessionRequest> {
  if (typeof raw !== "object" || raw === null) return None;
  const wire = raw as Record<string, unknown>;
  const { id, coaching_relationship_id, organization_id, requester_id, requested_start, duration_minutes, created_at } =
    wire;
  const status = Object.values(CoachingSessionRequestStatus).find((s) => s === wire.status);
  if (
    typeof id !== "string" ||
    typeof coaching_relationship_id !== "string" ||
    typeof organization_id !== "string" ||
    typeof requester_id !== "string" ||
    typeof requested_start !== "string" ||
    typeof duration_minutes !== "number" ||
    typeof created_at !== "string" ||
    !status
  ) {
    return None;
  }
  return Some({
    id,
    coaching_relationship_id,
    organization_id,
    requester_id,
    requested_start,
    duration_minutes,
    note: optionalText(wire.note),
    answer_note: optionalText(wire.answer_note),
    status,
    coaching_session_id: optionalText(wire.coaching_session_id),
    created_at: DateTime.fromISO(created_at),
  });
}

/** Leaves out the ones it can't read. */
export function parseCoachingSessionRequests(raw: readonly unknown[]): CoachingSessionRequest[] {
  return raw.map(parseCoachingSessionRequest).flatMap((request) => (request.some ? [request.val] : []));
}

export function coachingSessionRequestFailureOf(error: unknown): CoachingSessionRequestFailure {
  return unwrapOr(knownReasonOf(error, CoachingSessionRequestFailure), CoachingSessionRequestFailure.Other);
}
