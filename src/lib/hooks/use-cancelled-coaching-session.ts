import { useState } from "react";
import { cancelReasonOf, type CancelReason } from "@/lib/api/coaching-session-errors";
import {
  latchCancelled,
  type CancelledCoachingSession,
} from "@/lib/coaching-session-page-state";
import type { Id } from "@/types/general";
import { None, Some, type Option } from "@/types/option";

/** Why the session `id` was cancelled, once its read has answered 410; latched per id. */
export function useCancelledCoachingSession(id: Option<Id>, error: unknown): Option<CancelReason> {
  const [latched, setLatched] = useState<Option<CancelledCoachingSession>>(None);
  if (id.none) return None;
  const next = latchCancelled(latched, id.val, cancelReasonOf(error));
  if (next !== latched) setLatched(next);
  return next.some ? Some(next.val.reason) : None;
}
