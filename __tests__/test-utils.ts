import { type MoveRequest, MoveRequestStatus } from "@/types/move-request";
import { type CoachingSessionRequest, CoachingSessionRequestStatus } from "@/types/coaching-session-request";
import { DateTime } from "ts-luxon";
import { type WireInstant, wireInstantOf } from "@/types/wire-instant";
import { Action } from "@/types/action";
import { Agreement } from "@/types/agreement";
import { CoachingSession, EnrichedCoachingSession } from "@/types/coaching-session";
import { CoachingRelationshipWithUserNames, RelationshipKind, type RelationshipViewer } from "@/types/coaching-relationship";
import { RelationshipRole } from "@/types/relationship-role";
import type { Participant, Participants } from "@/types/participant";
import { Goal } from "@/types/goal";
import { ItemStatus } from "@/types/general";
import { Some, None } from "@/types/option";
import { Organization } from "@/types/organization";
import { Role, User, UserRole } from "@/types/user";
import { OAuthConnection } from "@/types/oauth-connection";

/**
 * Test data factories for consistent, readable test setup
 * Story: "Create realistic test data that reads like a story"
 */

export function createMockUser(overrides?: Partial<User>): User {
  const now = DateTime.now();
  return {
    id: "user-1",
    email: "jim@example.com",
    first_name: "Jim",
    last_name: "Hodapp",
    display_name: "Jim Hodapp",
    timezone: "America/Los_Angeles",
    default_coaching_session_duration_minutes: 60,
    working_hours_start: "08:00",
    working_hours_end: "17:30",
    reschedule_notice_hours: 24,
    roles: [],
    invite_status: null,
    created_at: now.toISO() ?? '', // User expects string, handle null case
    updated_at: now.toISO() ?? '',
    ...overrides,
  };
}

export function createMockUserRole(overrides?: Partial<UserRole>): UserRole {
  const now = DateTime.now();
  return {
    id: "user-role-1",
    user_id: "user-1",
    role: Role.User,
    organization_id: "org-1",
    created_at: now.toISO() ?? '',
    updated_at: now.toISO() ?? '',
    ...overrides,
  };
}

export function createMockOrganization(
  overrides?: Partial<Organization>
): Organization {
  const now = DateTime.now();
  return {
    id: "org-1",
    name: "Refactor Group",
    slug: "refactor-group",
    created_at: now, // Organization expects DateTime object
    updated_at: now,
    ...overrides,
  };
}

function createMockParticipant(overrides?: Partial<Participant>): Participant {
  return {
    id: "user-1",
    first_name: "Jim",
    last_name: "Hodapp",
    email: "jim@example.com",
    role: RelationshipRole.Coach,
    is_member: true,
    timezone: None,
    ...overrides,
  };
}

/** Per-seat participant overrides; ids and roles follow the relationship unless given. */
export interface MockSeats {
  coach?: Partial<Participant>;
  coachee?: Partial<Participant>;
}

/** [coach seat, coachee seat] for the given ids and kind, as the backend sends them. */
export function mockParticipants(
  coachId: string,
  coacheeId: string,
  kind: RelationshipKind,
  seats: MockSeats = {}
): Participants {
  const colleague = kind === RelationshipKind.Colleague;
  return [
    createMockParticipant({
      id: coachId,
      role: colleague ? RelationshipRole.Colleague : RelationshipRole.Coach,
      ...seats.coach,
    }),
    createMockParticipant({
      id: coacheeId,
      first_name: "Caleb",
      last_name: "Bourg",
      email: "caleb@example.com",
      role: colleague ? RelationshipRole.Colleague : RelationshipRole.Coachee,
      ...seats.coachee,
    }),
  ];
}

export function createMockRelationship(
  overrides?: Partial<CoachingRelationshipWithUserNames>,
  seats?: MockSeats
): CoachingRelationshipWithUserNames {
  const now = DateTime.now();
  const base = {
    id: "rel-1",
    coach_id: "user-1",
    coachee_id: "user-2",
    organization_id: "org-1",
    created_at: now, // CoachingRelationship expects DateTime object
    updated_at: now,
    kind: RelationshipKind.Coaching,
    // Seen by its coach, user-1, the viewer most tests sign in as.
    viewer: COACH_VIEWER,
    suggests_actions: true,
    scheduling_blocked_by: null,
    reschedule_notice_hours: None,
    default_coaching_session_duration_minutes: None,
    ...overrides,
  };
  return {
    ...base,
    participants:
      overrides?.participants ?? mockParticipants(base.coach_id, base.coachee_id, base.kind, seats),
  };
}

export const COACH_VIEWER: RelationshipViewer = {
  role: RelationshipRole.Coach,
  can_schedule_sessions: true,
  sees_all_actions: true,
};

export const COACHEE_VIEWER: RelationshipViewer = {
  role: RelationshipRole.Coachee,
  can_schedule_sessions: false,
  sees_all_actions: false,
};

export const COLLEAGUE_VIEWER: RelationshipViewer = {
  role: RelationshipRole.Colleague,
  can_schedule_sessions: true,
  sees_all_actions: true,
};

export function viewerFor(role: RelationshipRole): RelationshipViewer {
  switch (role) {
    case RelationshipRole.Coach:
      return COACH_VIEWER;
    case RelationshipRole.Coachee:
      return COACHEE_VIEWER;
    case RelationshipRole.Colleague:
      return COLLEAGUE_VIEWER;
  }
}

export function createMockSession(
  overrides?: Partial<CoachingSession>
): CoachingSession {
  const now = DateTime.now();
  return {
    id: "session-1",
    coaching_relationship_id: "rel-1",
    date: now.plus({ hours: 2 }).toISO() ?? '', // Date is ISO string
    duration_minutes: 60,
    title: None,
    coaching_session_series_id: None,
    organization_id: None,
    ical_recurrence_id: None,
    move_request: None,
    created_at: now, // CoachingSession expects DateTime object
    updated_at: now,
    ...overrides,
  };
}

/** A request from user-2 to move session-1 to 3:00 PM on Aug 20 in Chicago. */
export function createMockMoveRequest(overrides?: Partial<MoveRequest>): MoveRequest {
  return {
    id: "mr-1",
    coaching_session_id: "session-1",
    requester_id: "user-2",
    requested_start: "2026-08-20T20:00:00",
    note: None,
    answer_note: None,
    status: MoveRequestStatus.Pending,
    created_at: DateTime.fromISO("2026-08-17T15:00:00Z"),
    ...overrides,
  };
}

/** A request from user-2 for a session at 3:00 PM on Jan 8 in Chicago. */
export function createMockCoachingSessionRequest(overrides?: Partial<CoachingSessionRequest>): CoachingSessionRequest {
  return {
    id: "sr-1",
    coaching_relationship_id: "rel-1",
    organization_id: "org-1",
    requester_id: "user-2",
    requested_start: "2026-01-08T21:00:00",
    duration_minutes: 60,
    note: None,
    answer_note: None,
    status: CoachingSessionRequestStatus.Pending,
    coaching_session_id: None,
    created_at: DateTime.fromISO("2026-01-05T15:00:00Z"),
    ...overrides,
  };
}

/**
 * Create a session at a specific time relative to "now"
 * Story: "Make it easy to test different time scenarios"
 */
export function createSessionAt(minutesFromNow: number): CoachingSession {
  return createMockSession({
    date: DateTime.now().plus({ minutes: minutesFromNow }).toISO(),
  });
}

/**
 * Create an EnrichedCoachingSession fixture with sensible defaults for
 * relationship, coach, coachee, organization, and one goal. Override fields
 * via the partial argument.
 */
export function createMockEnrichedSession(
  overrides?: Partial<EnrichedCoachingSession>
): EnrichedCoachingSession {
  const now = DateTime.now();
  const session: Omit<EnrichedCoachingSession, "participants"> = {
    id: "session-1",
    coaching_relationship_id: "rel-1",
    date: now.plus({ hours: 2 }).toISO() ?? "",
    duration_minutes: 60,
    title: None,
    coaching_session_series_id: None,
    organization_id: None,
    ical_recurrence_id: None,
    move_request: None,
    created_at: now,
    updated_at: now,
    relationship: {
      id: "rel-1",
      coach_id: "coach-1",
      coachee_id: "coachee-1",
      organization_id: "org-1",
      created_at: now,
      updated_at: now,
      kind: RelationshipKind.Coaching,
      viewer: COACH_VIEWER,
      suggests_actions: true,
      scheduling_blocked_by: null,
      reschedule_notice_hours: None,
      default_coaching_session_duration_minutes: None,
    },
    organization: {
      id: "org-1",
      name: "Refactor Group",
      slug: "refactor-group",
      created_at: now,
      updated_at: now,
    },
    goals: [],
    topics: None,
    viewer_last_viewed_at: None,
    ...overrides,
  };
  if (overrides?.participants || !session.relationship) return { ...session, participants: overrides?.participants ?? None };
  const { coach_id, coachee_id, kind } = session.relationship;
  return {
    ...session,
    participants: Some(
      mockParticipants(coach_id, coachee_id, kind, {
        coach: { first_name: "Jim", last_name: "Hodapp", email: "coach@example.com" },
        coachee: { first_name: "Alex", last_name: "Chen", email: "coachee@example.com" },
      })
    ),
  };
}

/** Create an EnrichedCoachingSession offset by minutesFromNow. */
export function createEnrichedSessionAt(
  minutesFromNow: number,
  overrides?: Partial<EnrichedCoachingSession>
): EnrichedCoachingSession {
  return createMockEnrichedSession({
    date: DateTime.now().plus({ minutes: minutesFromNow }).toISO() ?? "",
    ...overrides,
  });
}

export function createMockGoal(overrides?: Partial<Goal>): Goal {
  const now = DateTime.now();
  return {
    id: "goal-1",
    coaching_relationship_id: "rel-1",
    created_in_session_id: "session-1",
    user_id: "user-1",
    title: "Improve communication",
    body: "Work on active listening",
    status: ItemStatus.NotStarted,
    status_changed_at: now,
    completed_at: now,
    target_date: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

/** A server-shaped wire instant for `at`, carrying microseconds. */
export const microsWireOf = (at: DateTime): WireInstant => wireInstantOf(at).replace(/Z$/, "417Z") as WireInstant;

export function createMockAction(overrides: Partial<Action> = {}): Action {
  const now = DateTime.now();
  const action: Action = {
    id: "action-1",
    coaching_session_id: "session-1",
    goal_id: None,
    body: "Follow up on resume review",
    user_id: "user-1",
    status: ItemStatus.NotStarted,
    status_changed_at: now,
    due_by: Some(now.plus({ days: 7 })),
    created_at: now,
    updated_at: now,
    updated_at_wire: microsWireOf(now),
    assignee_ids: ["user-1"],
    viewer_last_reviewed_at: None,
    ...overrides,
  };
  return overrides.updated_at_wire ? action : { ...action, updated_at_wire: microsWireOf(action.updated_at) };
}

export function createMockAgreement(
  overrides?: Partial<Agreement>
): Agreement {
  const now = DateTime.now();
  return {
    id: "agreement-1",
    coaching_session_id: "session-1",
    body: "Weekly check-in every Tuesday",
    user_id: "user-1",
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

export function createMockGoogleOAuthConnectionState(
  overrides?: Partial<OAuthConnection>
): OAuthConnection {
  return {
    provider: "google",
    email: "coach@gmail.com",
    connected_at: "2026-01-15T10:00:00Z",
    ...overrides,
  };
}

export function createMockZoomOAuthConnectionState(
  overrides?: Partial<OAuthConnection>
): OAuthConnection {
  return {
    provider: "zoom",
    email: "coach@zoom.us",
    connected_at: "2026-02-15T10:00:00Z",
    ...overrides,
  };
}
