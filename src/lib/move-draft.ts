import { otherParticipantInSession } from "@/lib/participants";
import type { DateTime } from "ts-luxon";
import type { StepRailItem } from "@/components/ui/step-dialog";
import { type PersonEntry, menuPerson } from "@/lib/people";
import {
  type Availability,
  type ClashState,
  type RuleInput,
  availabilityHint,
  resolveHint,
  rulePayload,
  stepRail,
} from "@/lib/schedule-draft";
import type { MoveScope, RepeatChoice, StepKind } from "@/lib/scheduling";
import { seriesSlotStart, sessionStartIn, toSessionDate } from "@/lib/session-window";
import type { CoachingSession, EnrichedCoachingSession } from "@/types/coaching-session";
import type { CoachingSessionSeriesWithSessions, SeriesRecurrence } from "@/types/coaching-session-series";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";
import type { Participant } from "@/types/participant";
import { Frequency, type RecurrenceEnd, type RescheduleSeriesRequest, type Weekday } from "@/types/recurrence";

const UNCHANGED_HINT = "Choose a new date or time.";
const SERIES_LOADING_HINT = "Loading the series…";

/** The other person in a relationship: their roster entry, else as `other` has them. */
export function relationshipPerson(
  relationshipId: Id,
  other: Option<Participant>,
  entries: PersonEntry[]
): Option<PersonEntry> {
  const entry = entries.find((e) => e.relationshipIds.includes(relationshipId));
  if (entry) return Some(entry);
  if (other.none) return None;
  const { id, first_name, last_name, email, timezone } = other.val;
  return Some({ person: menuPerson(id, first_name, last_name, email), relationshipIds: [relationshipId], timezone });
}

export function movePerson(session: EnrichedCoachingSession, userId: Id, entries: PersonEntry[]): Option<PersonEntry> {
  return relationshipPerson(session.coaching_relationship_id, otherParticipantInSession(session, userId), entries);
}

/** The dropped target, else the session's start, as "HH:mm" on its day in `timezone`. */
export function moveStart(
  session: EnrichedCoachingSession,
  target: Option<DateTime>,
  timezone: string
): { day: DateTime; time: string } {
  const start = target.some ? target.val.setZone(timezone) : sessionStartIn(session.date, timezone);
  return { day: start.startOf("day"), time: start.toFormat("HH:mm") };
}

export function startMoved(session: EnrichedCoachingSession, start: DateTime, timezone: string): boolean {
  return start.toMillis() !== sessionStartIn(session.date, timezone).toMillis();
}

/** The rule a this-and-following edit asks for, beside the series' current one. */
export interface FollowingRule {
  frequency: Frequency;
  interval: number;
  byWeekdays: Weekday[];
  current: SeriesRepeat;
}

/** The new rule fills the slots the series already has: same first slot, rhythm and weekdays. */
function sameSlots(anchor: CoachingSession, start: DateTime, rule: FollowingRule, timezone: string): boolean {
  const { current } = rule;
  return (
    seriesSlotStart(anchor, timezone).toMillis() === start.toMillis() &&
    rule.frequency === current.frequency &&
    rule.interval === current.interval &&
    rule.byWeekdays.length === current.byWeekdays.length &&
    rule.byWeekdays.every((day) => current.byWeekdays.includes(day))
  );
}

/**
 * Whether a this-and-following edit moves anything. With the series' slots unchanged, only the
 * anchor can move; any other rule moves the sessions on its slots.
 */
export function followingMoves(input: {
  anchor: CoachingSession;
  start: DateTime;
  rule: FollowingRule;
  timezone: string;
}): boolean {
  const { anchor, start, rule, timezone } = input;
  if (!sameSlots(anchor, start, rule, timezone)) return true;
  return sessionStartIn(anchor.date, timezone).toMillis() !== start.toMillis();
}

export function moveChanged(
  session: EnrichedCoachingSession,
  slot: { start: Option<DateTime>; minutes: number },
  timezone: string
): boolean {
  if (slot.minutes !== session.duration_minutes) return true;
  return slot.start.some && startMoved(session, slot.start.val, timezone);
}

export function moveHint(
  input: ClashState & { changed: boolean; following: boolean; seriesLoading: boolean; availability: Availability }
): Option<string> {
  // Without the series, the Repeat step shows defaults rather than its rule.
  if (input.following && input.seriesLoading) return Some(SERIES_LOADING_HINT);
  // A rule-only edit of this and following is a valid change.
  if (!input.changed && !input.following) return Some(UNCHANGED_HINT);
  const checking = availabilityHint(input.availability);
  return checking.some ? checking : resolveHint(input);
}

export function moveRail(
  input: ClashState & {
    order: StepKind[];
    step: StepKind;
    start: Option<DateTime>;
    changed: boolean;
    scope: MoveScope;
    repeat: RepeatChoice;
  }
): StepRailItem[] {
  const { changed, ...rest } = input;
  return stepRail({ ...rest, personName: None, whenDone: changed });
}

/** The Repeat step's starting point when moving this and following. */
export interface SeriesRepeat {
  frequency: Frequency;
  interval: number;
  byWeekdays: Weekday[];
  end: RecurrenceEnd;
}

function startMillis(session: CoachingSession): number {
  return sessionStartIn(session.date, "utc").toMillis();
}

export function seriesRepeatFrom(
  series: CoachingSessionSeriesWithSessions,
  session: CoachingSession
): SeriesRepeat {
  const { frequency, interval, by_weekdays, until } = series.rule.recurrence;
  const from = startMillis(session);
  return {
    ...(frequency === Frequency.Weekly && interval === 2
      ? { frequency: Frequency.Biweekly, interval: 1 }
      : { frequency, interval }),
    byWeekdays: by_weekdays ?? [],
    end: until.some
      ? { kind: "until", until: until.val }
      : { kind: "count", count: series.coaching_sessions.filter((s) => startMillis(s) >= from).length },
  };
}

/** A series' end date as read here, with the value stored for it. */
export interface StoredEnd {
  until: string;
  untilAt: string;
}

export function storedEndOf({ until, until_at }: SeriesRecurrence): Option<StoredEnd> {
  return until.some && until_at.some ? Some({ until: until.val, untilAt: until_at.val }) : None;
}

/** A kept end date is resent as stored, so saving from another zone never moves it. */
export function followingPayload(
  input: RuleInput & { sessionId: Id; minutes: number; storedEnd: Option<StoredEnd> }
): RescheduleSeriesRequest {
  const { end, storedEnd } = input;
  const kept = end.kind === "until" && storedEnd.some && storedEnd.val.until === end.until;
  return {
    coaching_session_id: input.sessionId,
    start_at: toSessionDate(input.start),
    duration_minutes: input.minutes,
    recurrence: { ...rulePayload(input), ...(kept ? { until: storedEnd.val.untilAt } : {}) },
  };
}

/** The earliest session starting at or after `now`. */
export function nextUnstartedSession<T extends CoachingSession>(sessions: T[], now: DateTime): Option<T> {
  const [next] = sessions
    .filter((s) => startMillis(s) >= now.toMillis())
    .sort((a, b) => startMillis(a) - startMillis(b));
  return next ? Some(next) : None;
}
