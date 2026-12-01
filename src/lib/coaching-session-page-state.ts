import { CancelReason } from "@/lib/api/coaching-session-errors";
import type { Id } from "@/types/general";
import { None, Some, type Option } from "@/types/option";

/** A session this page has seen answer 410, and why. */
export interface CancelledCoachingSession {
  id: Id;
  reason: CancelReason;
}

/**
 * The next latched value: once a session has answered 410 it stays cancelled,
 * so a later 5xx or network error can't re-enable its inputs.
 */
export function latchCancelled(
  latched: Option<CancelledCoachingSession>,
  id: Id,
  reason: Option<CancelReason>
): Option<CancelledCoachingSession> {
  if (latched.some && latched.val.id === id) return latched;
  return reason.some ? Some({ id, reason: reason.val }) : None;
}

export function cancelledSessionMessage(reason: CancelReason): string {
  switch (reason) {
    case CancelReason.Cancelled:
      return "This session was cancelled.";
    case CancelReason.SeriesCancelled:
      return "This session's series was cancelled.";
    case CancelReason.RescheduledAway:
      return "This session was removed when its series was rescheduled.";
    default: {
      const _exhaustive: never = reason;
      throw new Error(`Unhandled cancel reason: ${_exhaustive}`);
    }
  }
}
