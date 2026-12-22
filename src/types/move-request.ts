import { DateTime } from "ts-luxon";
import { errorReasonOf } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

export enum MoveRequestStatus {
  Pending = "pending",
  Accepted = "accepted",
  Declined = "declined",
  Withdrawn = "withdrawn",
  Lapsed = "lapsed",
}

/** A coachee's request to move one session to another time. */
export interface MoveRequest {
  id: Id;
  coaching_session_id: Id;
  requester_id: Id;
  /** Naive UTC, like a session's `date`. */
  requested_start: string;
  note: Option<string>;
  status: MoveRequestStatus;
  created_at: DateTime;
}

/** Body of a new request. */
export interface NewMoveRequest {
  requested_start: string;
  note?: string;
}

/** Why the backend refused; values match an error body's `details.reason`. */
export enum MoveRequestFailure {
  InsideNoticePeriod = "inside_notice_period",
  NotPending = "move_request_not_pending",
  SessionStarted = "session_started",
  RequestedStartInPast = "requested_start_in_past",
  RequestedStartUnchanged = "requested_start_unchanged",
  RequestedTimePassed = "requested_time_passed",
  ParticipantNotAMember = "participant_not_a_member",
  Other = "other",
}

function isMoveRequestStatus(value: unknown): value is MoveRequestStatus {
  return (
    value === MoveRequestStatus.Pending ||
    value === MoveRequestStatus.Accepted ||
    value === MoveRequestStatus.Declined ||
    value === MoveRequestStatus.Withdrawn ||
    value === MoveRequestStatus.Lapsed
  );
}

/** None for a missing, null or unreadable request. */
export function parseMoveRequest(raw: unknown): Option<MoveRequest> {
  if (typeof raw !== "object" || raw === null) return None;
  const { id, coaching_session_id, requester_id, requested_start, note, status, created_at } = raw as Record<
    string,
    unknown
  >;
  if (
    typeof id !== "string" ||
    typeof coaching_session_id !== "string" ||
    typeof requester_id !== "string" ||
    typeof requested_start !== "string" ||
    typeof created_at !== "string" ||
    !isMoveRequestStatus(status)
  ) {
    return None;
  }
  return Some({
    id,
    coaching_session_id,
    requester_id,
    requested_start,
    note: typeof note === "string" ? Some(note) : None,
    status,
    created_at: DateTime.fromISO(created_at),
  });
}

export function moveRequestFailureOf(error: unknown): MoveRequestFailure {
  const reason = errorReasonOf(error);
  const known = Object.values(MoveRequestFailure).find((r) => reason.some && r === reason.val);
  return known ?? MoveRequestFailure.Other;
}
