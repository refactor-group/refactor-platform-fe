import { DateTime } from "ts-luxon";
import type { Id } from "@/types/general";
import { None, Some, type Option } from "@/types/option";
import {
  isAction,
  transformActionWithAssignees,
  type Action,
  type ActionWithAssigneesWire,
} from "@/types/action";
import { transformAgreement, type Agreement } from "@/types/agreement";
import { isRelationshipRole, type RelationshipRole } from "@/types/relationship-role";

// Must always reflect the Rust types on the backend.
// See refactor-platform-rs PR #441:
//   domain/src/transcript_suggestion/review.rs
//   domain/src/transcript_suggestion/actions.rs

/** Where a suggestion's default due date came from. */
export enum DueSource {
  NextSession = "next_session",
  /** A week after a session that has not started yet. */
  WeekAfterSession = "week_after_session",
  /** A week from now. */
  SevenDays = "seven_days",
}

export function isDueSource(value: unknown): value is DueSource {
  return Object.values(DueSource).includes(value as DueSource);
}

/** Why a spoken deadline gave no due date. */
export enum UndatedReason {
  /** It names the next session, and none is scheduled. */
  NoNextSession = "no_next_session",
  /** It is vague or ambiguous, such as "soon" or "next week". */
  NotADate = "not_a_date",
}

function isUndatedReason(value: unknown): value is UndatedReason {
  return Object.values(UndatedReason).includes(value as UndatedReason);
}

/** A suggestion's review status, as a list filter. */
export enum SuggestionStatus {
  Pending = "pending",
  Dismissed = "dismissed",
}

/** Where a transcript's scan for suggestions stands. */
export enum ScanStatus {
  Unavailable = "unavailable",
  None = "none",
  Pending = "pending",
  Processing = "processing",
  Completed = "completed",
  Failed = "failed",
}

const SCAN_STATUSES: readonly string[] = Object.values(ScanStatus);

export function isScanStatus(value: unknown): value is ScanStatus {
  return typeof value === "string" && SCAN_STATUSES.includes(value);
}

/** The Action a suggestion would create, plus the spoken due phrase. */
export interface ActionProposal extends Action {
  /** Required here: a suggestion always proposes some text. */
  body: string;
  due_phrase: Option<string>;
}

/** The transcript segment a suggestion was extracted from. */
export interface SourceSegment {
  id: Id;
  /** Start offset within the recording, in milliseconds. */
  start_ms: number;
  speaker_role: Option<RelationshipRole>;
  speaker_label: string;
}

/** An existing action the suggestion likely repeats. */
export interface DuplicateOf {
  action_id: Id;
  body: Option<string>;
}

export interface DefaultDue {
  at: DateTime;
  /** None for a source this version does not know yet. */
  source: Option<DueSource>;
}

export interface ActionSuggestion {
  id: Id;
  coaching_session_id: Id;
  proposal: ActionProposal;
  quote: string;
  segment: SourceSegment;
  duplicate_of: Option<DuplicateOf>;
  default_due: DefaultDue;
  /** Why the spoken due_phrase gave no date; None when it did, or nothing was spoken. */
  undated_reason: Option<UndatedReason>;
  created_at: DateTime;
  /** None while pending. */
  resolved_by: Option<Id>;
  resolved_at: Option<DateTime>;
}

/** Reviewer edits sent with an accept. */
export interface ActionEdits {
  body: string;
  due_by: Option<DateTime>;
  assignee_ids: Id[];
  goal_id: Option<Id>;
}

type Wire = Record<string, unknown>;

function isRecord(value: unknown): value is Wire {
  return typeof value === "object" && value !== null;
}

function requireString(record: Wire, field: string, what: string): string {
  const value = record[field];
  if (typeof value !== "string") {
    throw new Error(`${what} has no string ${field}`);
  }
  return value;
}

function parseDateTime(value: unknown, what: string): DateTime {
  const dt = typeof value === "string" ? DateTime.fromISO(value) : null;
  if (!dt || !dt.isValid) {
    throw new Error(`${what} is not an ISO date: ${String(value)}`);
  }
  return dt;
}

function parseOptionalDateTime(value: unknown, what: string): Option<DateTime> {
  return value === null || value === undefined ? None : Some(parseDateTime(value, what));
}

function parseProposal(value: unknown): ActionProposal {
  if (!isAction(value)) {
    throw new Error("ActionSuggestion proposal is not an action");
  }
  const { due_phrase } = value as { due_phrase?: unknown };
  return {
    ...transformActionWithAssignees(value as unknown as ActionWithAssigneesWire),
    body: requireString(value as unknown as Wire, "body", "ActionSuggestion proposal"),
    due_phrase: typeof due_phrase === "string" ? Some(due_phrase) : None,
  };
}

/** The proposal as accept edits, with the reviewer's changes applied. */
export function proposalEdits(proposal: ActionProposal, changes: Partial<ActionEdits> = {}): ActionEdits {
  return {
    body: proposal.body,
    due_by: proposal.due_by,
    assignee_ids: proposal.assignee_ids ?? [],
    goal_id: proposal.goal_id,
    ...changes,
  };
}

function parseSegment(value: unknown): SourceSegment {
  if (!isRecord(value)) {
    throw new Error("ActionSuggestion segment is not an object");
  }
  if (typeof value.start_ms !== "number") {
    throw new Error("ActionSuggestion segment has no numeric start_ms");
  }
  return {
    id: requireString(value, "id", "ActionSuggestion segment"),
    start_ms: value.start_ms,
    speaker_role: isRelationshipRole(value.speaker_role) ? Some(value.speaker_role) : None,
    speaker_label: requireString(value, "speaker_label", "ActionSuggestion segment"),
  };
}

function parseDuplicateOf(value: unknown): Option<DuplicateOf> {
  if (value === null || value === undefined) return None;
  if (!isRecord(value)) {
    throw new Error("ActionSuggestion duplicate_of is not an object");
  }
  return Some({
    action_id: requireString(value, "action_id", "ActionSuggestion duplicate_of"),
    body: typeof value.body === "string" ? Some(value.body) : None,
  });
}

function parseDefaultDue(value: unknown): DefaultDue {
  if (!isRecord(value)) {
    throw new Error("ActionSuggestion default_due is not an object");
  }
  return {
    at: parseDateTime(value.at, "ActionSuggestion default_due.at"),
    // An unknown source reads as None, so a new one never hides the list.
    source: isDueSource(value.source) ? Some(value.source) : None,
  };
}

/**
 * Validates and narrows an API payload to `ActionSuggestion`. Throws on
 * shape drift so SWR surfaces it as `error`.
 */
export function parseActionSuggestion(value: unknown): ActionSuggestion {
  if (!isRecord(value)) {
    throw new Error("ActionSuggestion payload is not an object");
  }
  return {
    id: requireString(value, "id", "ActionSuggestion"),
    coaching_session_id: requireString(value, "coaching_session_id", "ActionSuggestion"),
    proposal: parseProposal(value.proposal),
    quote: requireString(value, "quote", "ActionSuggestion"),
    segment: parseSegment(value.segment),
    duplicate_of: parseDuplicateOf(value.duplicate_of),
    default_due: parseDefaultDue(value.default_due),
    // An unknown reason reads as None, so a new one never hides the list.
    undated_reason: isUndatedReason(value.undated_reason) ? Some(value.undated_reason) : None,
    created_at: parseDateTime(value.created_at, "ActionSuggestion created_at"),
    resolved_by: typeof value.resolved_by === "string" ? Some(value.resolved_by) : None,
    resolved_at: parseOptionalDateTime(value.resolved_at, "ActionSuggestion resolved_at"),
  };
}

/** Wire body for an accept. */
export interface ActionEditsWire {
  body: string;
  due_by: string | null;
  assignee_ids: Id[];
  goal_id: Id | null;
}

export function serializeActionEdits(edits: ActionEdits): ActionEditsWire {
  return {
    body: edits.body,
    due_by: edits.due_by.some ? edits.due_by.val.toISO() : null,
    assignee_ids: edits.assignee_ids,
    goal_id: edits.goal_id.some ? edits.goal_id.val : null,
  };
}

/** What accepting a suggestion creates. */
export enum AcceptAs {
  Action = "action",
  Agreement = "agreement",
}

/**
 * How to accept a suggestion. An action with no edits accepts the proposal as it stands; an
 * agreement with no body uses the proposal's text.
 */
export type Acceptance =
  | { as: AcceptAs.Action; edits: Option<ActionEdits> }
  | { as: AcceptAs.Agreement; body: Option<string> };

export type AcceptanceWire =
  | ({ as: AcceptAs.Action } & ActionEditsWire)
  | { as: AcceptAs.Agreement; body?: string };

/** The accept request body; None sends no body. */
export function serializeAcceptance(acceptance: Acceptance): Option<AcceptanceWire> {
  switch (acceptance.as) {
    case AcceptAs.Action:
      return acceptance.edits.some
        ? Some({ as: AcceptAs.Action, ...serializeActionEdits(acceptance.edits.val) })
        : None;
    case AcceptAs.Agreement:
      return Some(
        acceptance.body.some
          ? { as: AcceptAs.Agreement, body: acceptance.body.val }
          : { as: AcceptAs.Agreement }
      );
    default: {
      const _exhaustive: never = acceptance;
      throw new Error(`Unhandled acceptance: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** What an accept created. */
export type Accepted =
  | { type: AcceptAs.Action; action: Action }
  | { type: AcceptAs.Agreement; agreement: Agreement };

/** Narrows an accept response, which carries `type` beside the created entity's fields. */
export function parseAccepted(value: unknown): Accepted {
  if (!isRecord(value)) {
    throw new Error("Accept response is not an object");
  }
  const { type, ...entity } = value;
  switch (type) {
    case AcceptAs.Action:
      return {
        type: AcceptAs.Action,
        action: transformActionWithAssignees(entity as unknown as ActionWithAssigneesWire),
      };
    case AcceptAs.Agreement:
      return { type: AcceptAs.Agreement, agreement: transformAgreement(entity) as Agreement };
    default:
      throw new Error(`Unknown accept response type: ${String(type)}`);
  }
}
