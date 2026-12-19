import type { DateTime } from "ts-luxon";
import type { MenuPerson } from "@/components/ui/open-session/types";
import { type PersonActivity, personActivity } from "@/lib/person-activity";
import { sessionStartIn } from "@/lib/session-window";
import { otherParticipantOf } from "@/lib/participants";
import { calculateSessionUrgency } from "@/lib/utils/session";
import {
  type CoachingRelationshipWithUserNames,
  canScheduleNowIn,
  getRelationshipsForUser,
  sortRelationshipsByParticipantName,
} from "@/types/coaching-relationship";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import type { Option } from "@/types/option";
import { SessionUrgency } from "@/types/session-display";

/** A person and every relationship the user has with them (two when they coach each other). */
export interface PersonEntry {
  person: MenuPerson;
  relationshipIds: Id[];
  /** Their profile zone. */
  timezone: Option<string>;
}

export function initialsOf(first: string, last: string): string {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export function menuPerson(userId: Id, first: string, last: string, email: string): MenuPerson {
  return {
    userId,
    firstName: first,
    fullName: `${first} ${last}`.trim(),
    initials: initialsOf(first, last),
    email,
  };
}

export function otherParticipant(rel: CoachingRelationshipWithUserNames, userId: Id): MenuPerson {
  const { id, first_name, last_name, email } = otherParticipantOf(rel, userId);
  return menuPerson(id, first_name, last_name, email);
}

/** Case-insensitive substring match on the trimmed query; a blank query matches everyone. */
export function matchesPersonName(fullName: string, query: string): boolean {
  return fullName.toLowerCase().includes(query.trim().toLowerCase());
}

/** Matches on name or email, since two people can share a name. */
export function matchesPerson(person: { fullName: string; email: string }, query: string): boolean {
  return matchesPersonName(person.fullName, query) || matchesPersonName(person.email, query);
}

/** One entry per other person, holding each relationship the user has with them. */
export function peopleFor(
  userId: Id,
  relationships: CoachingRelationshipWithUserNames[]
): PersonEntry[] {
  const sorted = sortRelationshipsByParticipantName(
    getRelationshipsForUser(userId, relationships),
    userId
  );
  const byPerson = new Map<Id, PersonEntry>();
  for (const rel of sorted) {
    const other = otherParticipantOf(rel, userId);
    const entry = byPerson.get(other.id);
    if (entry) entry.relationshipIds.push(rel.id);
    else {
      const person = menuPerson(other.id, other.first_name, other.last_name, other.email);
      byPerson.set(other.id, { person, relationshipIds: [rel.id], timezone: other.timezone });
    }
  }
  return [...byPerson.values()];
}

/** The people the user may schedule with now (coachees and colleagues), in name order. */
export function schedulablePeople(
  userId: Id,
  relationships: CoachingRelationshipWithUserNames[]
): PersonEntry[] {
  return peopleFor(userId, relationships.filter(canScheduleNowIn));
}

export type ActivityByPerson = Map<Id, PersonActivity>;

/** Each person's activity from the sessions nearest now across their relationships. */
export function activityByPerson(
  people: PersonEntry[],
  sessions: EnrichedCoachingSession[],
  now: DateTime,
  timezone: string
): ActivityByPerson {
  return new Map(
    people.map(({ person, relationshipIds }) => {
      const theirs = sessions
        .filter((s) => relationshipIds.includes(s.coaching_relationship_id))
        .map((s) => ({
          start: sessionStartIn(s.date, timezone),
          over: calculateSessionUrgency(s) === SessionUrgency.Past,
          relationshipId: s.coaching_relationship_id,
        }));
      return [person.userId, personActivity(theirs, now)];
    })
  );
}
