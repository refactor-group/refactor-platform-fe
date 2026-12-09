import { DateTime } from "ts-luxon";
import { toSessionDate } from "@/lib/session-window";
import type { Action } from "@/types/action";
import { RelationshipKind } from "@/types/coaching-relationship";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { type CoachingSessionTopic, defaultCoachingSessionTopic } from "@/types/coaching-session-topic";
import { ItemStatus } from "@/types/general";
import { None, Some } from "@/types/option";
import { createMockAction, createMockEnrichedSession, mockParticipants } from "../test-utils";

export const CHICAGO = "America/Chicago";
export const VIEWER = "coach-1";
export const OTHER = "coachee-1";
/** Tuesday, Aug 18. */
export const NOW = DateTime.fromISO("2026-08-18T14:00:00", { zone: CHICAGO });
export const local = (iso: string) => DateTime.fromISO(iso, { zone: CHICAGO });

/** A topic by the other person, added the day before. */
export function topic(id: string, overrides: Partial<CoachingSessionTopic> = {}): CoachingSessionTopic {
  return { ...defaultCoachingSessionTopic(), id, user_id: OTHER, created_at: local("2026-08-17T09:00:00"), ...overrides };
}

/** A coaching session between the viewer and `first last`, with no topics. */
export function personSession(
  id: string,
  first: string,
  last: string,
  start: string,
  overrides: Partial<EnrichedCoachingSession> = {}
): EnrichedCoachingSession {
  return createMockEnrichedSession({
    id,
    coaching_relationship_id: `rel-${id}`,
    date: toSessionDate(local(start)),
    topics: None,
    participants: Some(
      mockParticipants(VIEWER, OTHER, RelationshipKind.Coaching, { coachee: { first_name: first, last_name: last } })
    ),
    ...overrides,
  });
}

/** The viewer's in-progress action from the Aug 11 session, four days overdue. */
export function dueAction(overrides: Partial<Action> = {}): Action {
  return createMockAction({
    id: "a1",
    coaching_session_id: "prev",
    body: "Send Priya the notes",
    status: ItemStatus.InProgress,
    status_changed_at: local("2026-08-12T09:00:00"),
    created_at: local("2026-08-11T15:00:00"),
    updated_at: local("2026-08-12T09:00:00"),
    due_by: Some(local("2026-08-14T12:00:00")),
    assignee_ids: [VIEWER],
    ...overrides,
  });
}

export const EHAB = personSession("ehab", "Ehab", "Hassan", "2026-08-18T14:30:00", { topics: Some([topic("t1"), topic("t2")]) });
export const PRIYA = personSession("priya", "Priya", "Patel", "2026-08-18T16:30:00");
