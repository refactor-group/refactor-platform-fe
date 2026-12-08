import { DateTime } from "ts-luxon";
import { Id } from "@/types/general";
import { SortOrder } from "@/types/sorting";
import { CoachingRelationship } from "@/types/coaching-relationship";
import { isParticipants, type Participants } from "@/types/participant";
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
  created_at: DateTime;
  updated_at: DateTime;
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

export function isCoachingSession(value: unknown): value is CoachingSession {
  if (!value || typeof value !== "object") {
    return false;
  }
  const object = value as Record<string, unknown>;

  return (
    typeof object.id === "string" &&
    typeof object.coaching_relationship_id === "string" &&
    typeof object.date === "string" &&
    typeof object.duration_minutes === "number" &&
    typeof object.created_at === "string" &&
    typeof object.updated_at === "string"
  );
}

export function isCoachingSessionArray(
  value: unknown
): value is CoachingSession[] {
  return Array.isArray(value) && value.every(isCoachingSession);
}

export function filterAndSortCoachingSessions(
  sessions: CoachingSession[],
  order: SortOrder,
  returnUpcoming: boolean
): CoachingSession[] {
  const now = new Date();

  // Filter sessions based on the `showUpcoming` parameter
  const filteredSessions = sessions.filter((session) => {
    const sessionDate = new Date(session.date.toString());
    if (returnUpcoming) {
      // Include sessions today that haven't started yet or are in the future
      return sessionDate >= now;
    } else {
      // Include past sessions only
      return sessionDate < now;
    }
  });

  // Sort the filtered sessions based on the order parameter
  if (order === SortOrder.Asc) {
    filteredSessions.sort(
      (a, b) =>
        new Date(a.date.toString()).getTime() -
        new Date(b.date.toString()).getTime()
    );
  } else if (order === SortOrder.Desc) {
    filteredSessions.sort(
      (a, b) =>
        new Date(b.date.toString()).getTime() -
        new Date(a.date.toString()).getTime()
    );
  }

  return filteredSessions;
}

export function getCoachingSessionById(
  id: string,
  sessions: CoachingSession[]
): CoachingSession {
  const session = sessions.find((session) => session.id === id);
  return session ? session : defaultCoachingSession();
}

/** Wire shape where Option fields are unwrapped to string | null for JSON. */
export type CoachingSessionWire = Omit<
  CoachingSession,
  "title" | "coaching_session_series_id" | "display_title" | "organization_id" | "ical_recurrence_id"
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
    series: transformSeriesSummary(raw.series),
    topics: Array.isArray(raw.topics)
      ? Some(raw.topics.map(transformCoachingSessionTopic))
      : None,
    viewer_last_viewed_at: transformViewedAt(raw.viewer_last_viewed_at),
  };
}

function transformViewedAt(raw: unknown): Option<DateTime> {
  if (typeof raw !== "string") return None;
  const at = DateTime.fromISO(raw, { setZone: true });
  return at.isValid ? Some(at) : None;
}

function transformParticipants(raw: any): Option<Participants> {
  if (raw.relationship == null) return None;
  if (!isParticipants(raw.participants)) {
    throw new Error("Unexpected coaching session participants shape");
  }
  return Some(raw.participants);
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
  // display_title, series, organization_id, topics and viewer_last_viewed_at are read-only — never send them back.
  const {
    display_title: _displayTitle,
    series: _series,
    organization_id: _organizationId,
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
    created_at: now,
    updated_at: now,
  };
}

export function defaultCoachingSessions(): CoachingSession[] {
  return [defaultCoachingSession()];
}

export function coachingSessionToString(
  coaching_session: CoachingSession | undefined
): string {
  return JSON.stringify(coaching_session);
}

export function coachingSessionsToString(
  coaching_sessions: CoachingSession[] | undefined
): string {
  return JSON.stringify(coaching_sessions);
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

/**
 * Type guard to check if value is an EnrichedCoachingSession
 */
export function isEnrichedCoachingSession(
  value: unknown
): value is EnrichedCoachingSession {
  // EnrichedCoachingSession extends CoachingSession, so just check base fields
  return isCoachingSession(value);
}

/**
 * Type guard array check for EnrichedCoachingSession
 */
export function isEnrichedCoachingSessionArray(
  value: unknown
): value is EnrichedCoachingSession[] {
  return Array.isArray(value) && value.every(isEnrichedCoachingSession);
}
