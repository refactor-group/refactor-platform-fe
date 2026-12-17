import { isValidTimezone } from "@/lib/timezone-utils";
import { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";
import { isRelationshipRole, RelationshipRole } from "@/types/relationship-role";

/**
 * One person in a coaching relationship, as the backend describes them.
 *
 * This must always reflect the Rust struct on the backend
 * domain::coaching_relationship::Participant
 */
export interface Participant {
  id: Id;
  first_name: string;
  last_name: string;
  email: string;
  /** Computed by the backend; never derive it from coach_id or coachee_id. */
  role: RelationshipRole;
  /** False once they leave the organization: nothing new can be scheduled with or assigned to them. */
  is_member: boolean;
  /** Their profile zone, IANA; none from a backend that doesn't send it yet. */
  timezone: Option<string>;
}

/** Always [coach seat, coachee seat]; still, find a participant by id, never by index. */
export type Participants = [Participant, Participant];

function parseParticipant(value: unknown): Option<Participant> {
  if (!value || typeof value !== "object") return None;
  const { id, first_name, last_name, email, role, is_member, timezone } = value as Record<string, unknown>;
  if (
    typeof id !== "string" ||
    typeof first_name !== "string" ||
    typeof last_name !== "string" ||
    typeof email !== "string" ||
    !isRelationshipRole(role) ||
    typeof is_member !== "boolean"
  ) {
    return None;
  }
  return Some({
    id,
    first_name,
    last_name,
    email,
    role,
    is_member,
    timezone: typeof timezone === "string" && isValidTimezone(timezone) ? Some(timezone) : None,
  });
}

/** Both participants as the backend sent them, or none for any other shape. */
export function parseParticipants(value: unknown): Option<Participants> {
  if (!Array.isArray(value) || value.length !== 2) return None;
  const [coach, coachee] = value.map(parseParticipant);
  return coach.some && coachee.some ? Some([coach.val, coachee.val]) : None;
}
