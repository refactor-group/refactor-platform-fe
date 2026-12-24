import { DateTime } from "ts-luxon";
import { Id, parseViewerMarker } from "@/types/general";
import { CoachingRelationship, type CoachingRelationshipWithUserNames, parseSchedulingSettings } from "@/types/coaching-relationship";
import { type MoveRequest, parseMoveRequest } from "@/types/move-request";
import { parseParticipants, type Participants } from "@/types/participant";
import { Organization } from "@/types/organization";
import { Goal } from "@/types/goal";
import { Agreement } from "@/types/agreement";
import { Provider } from "@/types/provider";
import { FALLBACK_DURATION_MINUTES } from "@/types/coaching-session-duration";
import { type Option, Some, None } from "@/types/option";
import {
  type CoachingSessionTopic,
  transformCoachingSessionTopic,
} from "@/types/coaching-session-topic";

// This must always reflect the Rust struct on the backend
// entity::coaching_sessions::Model
export interface CoachingSession {
  id: Id;
  coaching_relationship_id: Id;
  date: string;
  duration_minutes: number;
  title: Option<string>; // None = no human-set title
  // Backend-composed display title (title -> first topic -> first goal). Present
  // on the list/enriched reads, absent on the single-session read. None when the
  // backend couldn't derive one — the FE supplies the placeholder.
  display_title?: Option<string>;
  meeting_url?: string;
  provider?: Provider;
  coaching_session_series_id: Option<Id>;
  // Owning organization; only the single-session read carries it.
  organization_id: Option<Id>;
  // The series slot this session occupies (naive UTC, like `date`); kept when moved alone.
  ical_recurrence_id: Option<string>;
  // Read-only: the pending request, or the requester's own answered one until they've seen it.
  move_request: Option<MoveRequest>;
  created_at: DateTime;
  updated_at: DateTime;
}

export interface NewCoachingSession extends CoachingSession {
  /** The request for a session this one answers. */
  coaching_session_request_id?: Id;
}

/**
 * Include options for fetching related coaching session data
 * Maps to the backend IncludeParam enum
 */
export enum CoachingSessionInclude {
  Relationship = "relationship",
  Organization = "organization",
  Goal = "goal",
  Agreements = "agreements",
  Series = "series",
  Topics = "topics",
}

/** The part of a session's series the list view needs. */
interface CoachingSessionSeriesSummary {
  id: Id;
  last_session_date: DateTime; // parsed as UTC, like session.date
}

/**
 * Enriched coaching session with optional related data
 * Matches the backend EnrichedSession response
 *
 * This must always reflect the Rust struct on the backend
 * entity_api::coaching_session::EnrichedSession
 *
 * This type extends CoachingSession with optional fields that are populated
 * based on the include parameter sent to the API.
 *
 * NOTE: The backend returns participants as a TOP-LEVEL field, not nested
 * inside the relationship object.
 */
export interface EnrichedCoachingSession extends CoachingSession {
  /** Relationship data with IDs only (included when include=relationship) */
  relationship?: CoachingRelationship;

  /** Some with include=relationship. */
  participants: Option<Participants>;

  /** Organization data (included when include=organization, requires relationship) */
  organization?: Organization;

  /** Goals array — up to 3 InProgress goals (included when include=goal) */
  goals?: Goal[];

  /** Agreement (included when include=agreements) */
  agreement?: Agreement;

  /** None when absent from the read (not requested, or not in a series); callers can't tell which. */
  series?: Option<CoachingSessionSeriesSummary>;

  /** None when not included (include=topics). */
  topics: Option<CoachingSessionTopic[]>;

  /** When the viewer last opened this session; None if never, or when the read doesn't carry it. */
  viewer_last_viewed_at: Option<DateTime>;
}

/** The session as a list read with include=relationship returns it, from what the page already loaded. */
export function withRelationship(
  session: CoachingSession,
  { participants, ...relationship }: CoachingRelationshipWithUserNames
): EnrichedCoachingSession {
  return { ...session, relationship, participants: Some(participants), topics: None, viewer_last_viewed_at: None };
}

/** Wire shape where Option fields are unwrapped to string | null for JSON. */
export type CoachingSessionWire = Omit<
  CoachingSession,
  "title" | "coaching_session_series_id" | "display_title" | "organization_id" | "ical_recurrence_id" | "move_request"
> & {
  title: string | null;
  ical_recurrence_id: string | null;
  coaching_session_series_id?: Id;
};

/** Parse boundary transform: wraps the wire title into Option<string>.
 * Tolerates an empty response body (the BE returns 204/`data: null` on PUT) —
 * callers revalidate via SWR, so a default placeholder is harmless.
 *
 * `title` is the only field needing normalization; the spread is deliberate so
 * the EnrichedCoachingSession include-fields (coach/coachee/goals/…) pass
 * through untouched when this is reused for the enriched list endpoint. */
export function transformCoachingSession(raw: any): EnrichedCoachingSession {
  if (raw == null) {
    return { ...defaultCoachingSession(), topics: None, participants: None, viewer_last_viewed_at: None };
  }
  return {
    ...raw,
    relationship: transformRelationship(raw.relationship),
    participants: transformParticipants(raw),
    title: typeof raw.title === "string" ? Some(raw.title) : None,
    // string -> Some, null -> None, absent (single read) -> undefined.
    display_title:
      typeof raw.display_title === "string"
        ? Some(raw.display_title)
        : raw.display_title === null
          ? None
          : undefined,
    coaching_session_series_id:
      typeof raw.coaching_session_series_id === "string"
        ? Some(raw.coaching_session_series_id)
        : None,
    organization_id:
      typeof raw.organization_id === "string" ? Some(raw.organization_id) : None,
    ical_recurrence_id:
      typeof raw.ical_recurrence_id === "string" ? Some(raw.ical_recurrence_id) : None,
    move_request: parseMoveRequest(raw.move_request),
    series: transformSeriesSummary(raw.series),
    topics: Array.isArray(raw.topics)
      ? Some(raw.topics.map(transformCoachingSessionTopic))
      : None,
    viewer_last_viewed_at: parseViewerMarker(raw.viewer_last_viewed_at),
  };
}

function transformRelationship(raw: any): CoachingRelationship | undefined {
  return raw ? { ...raw, ...parseSchedulingSettings(raw) } : undefined;
}

function transformParticipants(raw: any): Option<Participants> {
  if (raw.relationship == null) return None;
  const participants = parseParticipants(raw.participants);
  if (participants.none) throw new Error("Unexpected coaching session participants shape");
  return participants;
}

function transformSeriesSummary(raw: any): Option<CoachingSessionSeriesSummary> {
  if (typeof raw?.id !== "string" || typeof raw?.last_session_date !== "string") {
    return None;
  }
  return Some({
    id: raw.id,
    last_session_date: DateTime.fromISO(raw.last_session_date, { zone: "utc" }),
  });
}

/** Converts a CoachingSession to wire format, unwrapping the Option title. */
export function serializeCoachingSession(
  session: CoachingSession &
    Partial<Pick<EnrichedCoachingSession, "series" | "topics" | "viewer_last_viewed_at">>
): CoachingSessionWire {
  // display_title, series, organization_id, move_request, topics and viewer_last_viewed_at are read-only — never send them back.
  const {
    display_title: _displayTitle,
    series: _series,
    organization_id: _organizationId,
    move_request: _moveRequest,
    topics: _topics,
    viewer_last_viewed_at: _viewerLastViewedAt,
    ...rest
  } = session;
  return {
    ...rest,
    title: session.title.some ? session.title.val : null,
    coaching_session_series_id: session.coaching_session_series_id.some
      ? session.coaching_session_series_id.val
      : undefined,
    ical_recurrence_id: session.ical_recurrence_id.some ? session.ical_recurrence_id.val : null,
  };
}

export function defaultCoachingSession(): CoachingSession {
  var now = DateTime.now();
  return {
    id: "",
    coaching_relationship_id: "",
    date: "",
    duration_minutes: FALLBACK_DURATION_MINUTES,
    title: None,
    coaching_session_series_id: None,
    organization_id: None,
    ical_recurrence_id: None,
    move_request: None,
    created_at: now,
    updated_at: now,
  };
}

/**
 * Returns true when the coaching session is considered "past."
 *
 * By default a session is past once the current time exceeds the session
 * start plus the session's own `duration_minutes`. Callers that need a
 * different boundary — for example end-of-day in the user's timezone — can
 * supply a custom `cutoff` DateTime that overrides the default calculation.
 *
 * Callers driving recomputation off a ticking React state (e.g. the dashboard
 * partition that re-buckets on the minute) can pass an explicit `now` so the
 * memo's dependency array actually reflects the time read by this helper.
 */
export function isPastSession(
  session: CoachingSession,
  options?: { cutoff?: DateTime; now?: DateTime }
): boolean {
  const now = options?.now ?? DateTime.now();
  if (options?.cutoff) {
    return now > options.cutoff;
  }
  const sessionDate = DateTime.fromISO(session.date, { zone: 'utc' });
  const sessionEnd = sessionDate.plus({ minutes: session.duration_minutes });
  return sessionEnd < now;
}

export function isSessionToday(session: CoachingSession): boolean {
  const sessionDate = DateTime.fromISO(session.date, { zone: 'utc' }).toLocal();
  const today = DateTime.now();
  return sessionDate.hasSame(today, 'day');
}

export function isFutureSession(session: CoachingSession): boolean {
  const sessionDate = DateTime.fromISO(session.date, { zone: 'utc' });
  const now = DateTime.now();
  return sessionDate > now;
}
