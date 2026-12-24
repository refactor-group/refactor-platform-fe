import type { CancelReason } from "@/lib/api/coaching-session-errors";
import type { Id } from "@/types/general";

/** Someone else canceled one of the viewer's sessions, or a series of them, and the viewer hasn't said OK yet. */
export interface CoachingSessionCancellation {
  id: Id;
  coaching_relationship_id: Id;
  cancelled_by_user_id: Id;
  reason: CancelReason;
  /** Naive UTC, like a session's `date`; the first one canceled of a series. */
  session_start: string;
}
