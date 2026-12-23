import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import type { Option } from "@/types/option";

const bare = <T>(option: Option<T>) => (option.some ? option.val : null);

/** A relationship as the backend sends it. */
export const relationshipWire = (r: CoachingRelationshipWithUserNames) => ({
  ...r,
  reschedule_notice_hours: bare(r.reschedule_notice_hours),
  default_coaching_session_duration_minutes: bare(r.default_coaching_session_duration_minutes),
});

/** A session request as the backend sends it. */
export const requestWire = (r: CoachingSessionRequest) => ({
  ...r,
  note: bare(r.note),
  answer_note: bare(r.answer_note),
  coaching_session_id: bare(r.coaching_session_id),
});
