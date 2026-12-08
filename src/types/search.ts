// ─── Search Types (GET /search) ──────────────────────────────────────
// Mirrors the backend's keyword search contract: one endpoint, one merged
// hit list across entity types, keyset pagination via an opaque cursor.

import { Id, ItemStatus } from "@/types/general";
import { type Option, Some, None } from "@/types/option";
import { TopicStatus } from "@/types/coaching-session-topic";

/** Hit variants the frontend knows how to render and link to. */
export enum SearchHitType {
  CoachingSession = "coaching_session",
  Goal = "goal",
  Action = "action",
  Agreement = "agreement",
  Topic = "topic",
  /** An AI suggestion still awaiting review; accepted ones surface as the entity they created. */
  TranscriptSuggestion = "transcript_suggestion",
  /** One matching segment of a session's transcript. */
  Transcript = "transcript",
  /** A person the caller administers; only admins receive these. */
  User = "user",
  Organization = "organization",
}

/** Values accepted by the `types` query parameter. */
export enum SearchableType {
  CoachingSessions = "coaching_sessions",
  Goals = "goals",
  Actions = "actions",
  Agreements = "agreements",
  Topics = "topics",
  TranscriptSuggestions = "transcript_suggestions",
  Transcripts = "transcripts",
  Users = "users",
  Organizations = "organizations",
}

/** The `types` value that asks for each hit type. */
const SEARCHABLE_TYPE_OF: Record<SearchHitType, SearchableType> = {
  [SearchHitType.CoachingSession]: SearchableType.CoachingSessions,
  [SearchHitType.Goal]: SearchableType.Goals,
  [SearchHitType.Action]: SearchableType.Actions,
  [SearchHitType.Agreement]: SearchableType.Agreements,
  [SearchHitType.Topic]: SearchableType.Topics,
  [SearchHitType.TranscriptSuggestion]: SearchableType.TranscriptSuggestions,
  [SearchHitType.Transcript]: SearchableType.Transcripts,
  [SearchHitType.User]: SearchableType.Users,
  [SearchHitType.Organization]: SearchableType.Organizations,
};

/** People and organizations. Searched on their own: nothing caps them per page, so mixed in they could crowd out content. */
export const DIRECTORY_TYPES: readonly SearchableType[] = [
  SearchableType.Users,
  SearchableType.Organizations,
];

/** Every content type this client can parse a hit for. */
export const CONTENT_TYPES: readonly SearchableType[] = Object.values(SEARCHABLE_TYPE_OF).filter(
  (type) => !DIRECTORY_TYPES.includes(type)
);

/** What accepting a transcript suggestion creates. */
export enum TranscriptSuggestionTarget {
  Action = "action",
}

export enum SearchMode {
  Keyword = "keyword",
  Semantic = "semantic",
  Hybrid = "hybrid",
}

/** Stable machine-readable discriminators on 400 responses. */
export enum SearchErrorCode {
  QueryTooShort = "query_too_short",
  UnknownType = "unknown_type",
  ContradictoryParams = "contradictory_params",
  MalformedCursor = "malformed_cursor",
  ModeUnavailable = "mode_unavailable",
  KeywordWeightOutOfRange = "keyword_weight_out_of_range",
  InvalidTimezone = "invalid_timezone",
}

/** Backend enforces this after trimming; mirrored client-side to skip the round trip. */
export const SEARCH_MIN_QUERY_LENGTH = 2;
/** Backend silently truncates longer queries. */
export const SEARCH_MAX_QUERY_LENGTH = 256;

interface SearchHitBase {
  id: Id;
  score: number;
  title: string;
  snippet: Option<string>;
  created_at: string;
}

interface ContentHitBase extends SearchHitBase {
  organization_id: Id;
  coaching_relationship_id: Option<Id>;
}

interface EditableHitBase extends ContentHitBase {
  updated_at: string;
}

export interface CoachingSessionHit extends EditableHitBase {
  type: SearchHitType.CoachingSession;
  date: string;
}

export interface GoalHit extends EditableHitBase {
  type: SearchHitType.Goal;
  status: ItemStatus;
  created_in_session_id: Option<Id>;
}

export interface ActionHit extends EditableHitBase {
  type: SearchHitType.Action;
  coaching_session_id: Option<Id>;
  goal_id: Option<Id>;
  status: ItemStatus;
  due_by: Option<string>;
  session_date: Option<string>;
  session_title: Option<string>;
}

export interface AgreementHit extends EditableHitBase {
  type: SearchHitType.Agreement;
  coaching_session_id: Option<Id>;
  session_date: Option<string>;
  session_title: Option<string>;
}

export interface TopicHit extends EditableHitBase {
  type: SearchHitType.Topic;
  coaching_session_id: Option<Id>;
  status: TopicStatus;
}

/** Always pending: there is no `status`, since accepted and dismissed suggestions never match. */
export interface TranscriptSuggestionHit extends EditableHitBase {
  type: SearchHitType.TranscriptSuggestion;
  target: TranscriptSuggestionTarget;
  coaching_session_id: Option<Id>;
  session_date: string;
  session_title: string;
}

/** One segment of a session's transcript. `title` names the session: its title, else its first topic or goal. Segments are never edited, so there is no `updated_at`. */
export interface TranscriptHit extends ContentHitBase {
  type: SearchHitType.Transcript;
  coaching_session_id: Id;
  session_date: string;
  /** Where the segment starts in the recording. */
  start_ms: number;
}

/** `title` is the display name, else first and last name, else the email. The name fields behind it are not modeled: nothing reads them. */
export interface UserHit extends SearchHitBase {
  type: SearchHitType.User;
  updated_at: string;
  email: string;
  /** For an organization admin, only the organizations they administer, and never empty. A super admin gets the full membership, which can be empty. */
  organization_ids: Id[];
}

/** `title` is the organization's name. */
export interface OrganizationHit extends SearchHitBase {
  type: SearchHitType.Organization;
  updated_at: string;
  slug: string;
}

export type ContentHit =
  | CoachingSessionHit
  | GoalHit
  | ActionHit
  | AgreementHit
  | TopicHit
  | TranscriptSuggestionHit
  | TranscriptHit;

export type DirectoryHit = UserHit | OrganizationHit;

export type SearchHit = ContentHit | DirectoryHit;

export function isDirectoryHit(hit: SearchHit): hit is DirectoryHit {
  return hit.type === SearchHitType.User || hit.type === SearchHitType.Organization;
}

export function isContentHit(hit: SearchHit): hit is ContentHit {
  return !isDirectoryHit(hit);
}

/** The wire response also echoes `query` and `limit`; nothing here reads them, so they are not modeled. */
export interface SearchResponse {
  hits: SearchHit[];
  next_cursor: Option<string>;
}

/** Client-side filters. Everything is optional except `q`. */
export interface SearchParams {
  q: string;
  types?: SearchableType[];
  organization_id?: Id;
  coaching_relationship_id?: Id;
  user_id?: Id;
  coaching_session_id?: Id;
  goal_id?: Id;
  goal_filter?: "all" | "linked" | "unlinked";
  status?: ItemStatus;
  topic_status?: TopicStatus;
  created_from?: string;
  created_to?: string;
  updated_from?: string;
  updated_to?: string;
  tz?: string;
  limit?: number;
  cursor?: string;
  mode?: SearchMode;
}

/** Typed failure at the search API boundary. */
export type SearchError =
  | { kind: "validation"; code: SearchErrorCode; message: string }
  | { kind: "rate_limited" }
  | { kind: "unavailable" }
  | { kind: "network" }
  | { kind: "unknown"; message: string };

// ─── Parsing ─────────────────────────────────────────────────────────

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null;
}

function optionalString(value: unknown): Option<string> {
  return typeof value === "string" ? Some(value) : None;
}

function requireString(obj: Raw, field: string): string {
  const value = obj[field];
  if (typeof value !== "string") {
    throw new Error(`Invalid search hit: expected string \`${field}\``);
  }
  return value;
}

function requireNumber(obj: Raw, field: string): number {
  const value = obj[field];
  if (typeof value !== "number") {
    throw new Error(`Invalid search hit: expected number \`${field}\``);
  }
  return value;
}

function parseEnum<E extends string>(
  values: readonly E[],
  value: unknown,
  fallback: E
): E {
  return values.includes(value as E) ? (value as E) : fallback;
}

function requireStrings(obj: Raw, field: string): string[] {
  const value = obj[field];
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new Error(`Invalid search hit: expected string array \`${field}\``);
  }
  return value;
}

function parseBase(obj: Raw): SearchHitBase {
  return {
    id: requireString(obj, "id"),
    score: requireNumber(obj, "score"),
    title: requireString(obj, "title"),
    snippet: optionalString(obj.snippet),
    created_at: requireString(obj, "created_at"),
  };
}

function parseContentBase(obj: Raw): ContentHitBase {
  return {
    ...parseBase(obj),
    organization_id: requireString(obj, "organization_id"),
    coaching_relationship_id: optionalString(obj.coaching_relationship_id),
  };
}

function parseEditableBase(obj: Raw): EditableHitBase {
  return { ...parseContentBase(obj), updated_at: requireString(obj, "updated_at") };
}

const ITEM_STATUSES = Object.values(ItemStatus);
const TOPIC_STATUSES = Object.values(TopicStatus);
const SUGGESTION_TARGETS = Object.values(TranscriptSuggestionTarget);

/**
 * Parses one raw hit. Returns `None` for hit types this client doesn't know,
 * which the backend adds additively over time and asks us to ignore.
 */
export function parseSearchHit(value: unknown): Option<SearchHit> {
  if (!isRecord(value) || typeof value.type !== "string") {
    throw new Error("Invalid search hit: expected object with string `type`");
  }

  switch (value.type) {
    case SearchHitType.CoachingSession:
      return Some({
        ...parseEditableBase(value),
        type: SearchHitType.CoachingSession,
        date: requireString(value, "date"),
      });
    case SearchHitType.Goal:
      return Some({
        ...parseEditableBase(value),
        type: SearchHitType.Goal,
        status: parseEnum(ITEM_STATUSES, value.status, ItemStatus.NotStarted),
        created_in_session_id: optionalString(value.created_in_session_id),
      });
    case SearchHitType.Action:
      return Some({
        ...parseEditableBase(value),
        type: SearchHitType.Action,
        coaching_session_id: optionalString(value.coaching_session_id),
        goal_id: optionalString(value.goal_id),
        status: parseEnum(ITEM_STATUSES, value.status, ItemStatus.NotStarted),
        due_by: optionalString(value.due_by),
        session_date: optionalString(value.session_date),
        session_title: optionalString(value.session_title),
      });
    case SearchHitType.Agreement:
      return Some({
        ...parseEditableBase(value),
        type: SearchHitType.Agreement,
        coaching_session_id: optionalString(value.coaching_session_id),
        session_date: optionalString(value.session_date),
        session_title: optionalString(value.session_title),
      });
    case SearchHitType.Topic:
      return Some({
        ...parseEditableBase(value),
        type: SearchHitType.Topic,
        coaching_session_id: optionalString(value.coaching_session_id),
        status: parseEnum(TOPIC_STATUSES, value.status, TopicStatus.Open),
      });
    case SearchHitType.TranscriptSuggestion:
      return Some({
        ...parseEditableBase(value),
        type: SearchHitType.TranscriptSuggestion,
        target: parseEnum(SUGGESTION_TARGETS, value.target, TranscriptSuggestionTarget.Action),
        coaching_session_id: optionalString(value.coaching_session_id),
        session_date: requireString(value, "session_date"),
        session_title: requireString(value, "session_title"),
      });
    case SearchHitType.Transcript:
      return Some({
        ...parseContentBase(value),
        type: SearchHitType.Transcript,
        coaching_session_id: requireString(value, "coaching_session_id"),
        session_date: requireString(value, "session_date"),
        start_ms: requireNumber(value, "start_ms"),
      });
    case SearchHitType.User:
      return Some({
        ...parseBase(value),
        type: SearchHitType.User,
        updated_at: requireString(value, "updated_at"),
        email: requireString(value, "email"),
        organization_ids: requireStrings(value, "organization_ids"),
      });
    case SearchHitType.Organization:
      return Some({
        ...parseBase(value),
        type: SearchHitType.Organization,
        updated_at: requireString(value, "updated_at"),
        slug: requireString(value, "slug"),
      });
    default:
      return None;
  }
}

/** Validates and normalizes the `data` payload of a 200 search response. */
export function parseSearchResponse(value: unknown): SearchResponse {
  if (!isRecord(value) || !Array.isArray(value.hits)) {
    throw new Error("Invalid SearchResponse data");
  }

  const hits: SearchHit[] = [];
  for (const raw of value.hits) {
    const hit = parseSearchHit(raw);
    if (hit.some) hits.push(hit.val);
  }

  return { hits, next_cursor: optionalString(value.next_cursor) };
}

// ─── Snippets ────────────────────────────────────────────────────────

export interface SnippetSegment {
  text: string;
  highlighted: boolean;
}

const MARK_PATTERN = /<mark>([\s\S]*?)<\/mark>/g;

// `&amp;` last, so an escaped entity like `&amp;lt;` doesn't become `<`.
const unescapeSnippetText = (text: string): string =>
  text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/**
 * Splits a backend snippet on its `<mark>` markers into plain and highlighted
 * text segments so it can be rendered as text nodes, never as HTML. The
 * backend HTML-escapes stored text before adding markers, so each segment is
 * unescaped here.
 */
export function splitSnippet(snippet: string): SnippetSegment[] {
  const segments: SnippetSegment[] = [];
  const push = (text: string, highlighted: boolean) =>
    segments.push({ text: unescapeSnippetText(text), highlighted });
  let cursor = 0;
  for (const match of snippet.matchAll(MARK_PATTERN)) {
    const start = match.index;
    if (start > cursor) push(snippet.slice(cursor, start), false);
    if (match[1].length > 0) push(match[1], true);
    cursor = start + match[0].length;
  }
  if (cursor < snippet.length) push(snippet.slice(cursor), false);
  return segments;
}

/** True once a query is worth sending: backend rejects anything shorter after trimming. */
export function isSearchableQuery(q: string): boolean {
  return q.trim().length >= SEARCH_MIN_QUERY_LENGTH;
}
