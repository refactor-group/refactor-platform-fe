import { CancelReason } from "@/lib/api/coaching-session-errors";
import { requestTimeText } from "@/lib/move-request";
import type { CoachingSessionCancellation } from "@/types/coaching-session-cancellation";
import type { Option } from "@/types/option";

/** What the dashboard's toast says about a cancellation. `canceler` is a first name, when it's known. */
export function cancellationMessage(
  { id, reason, session_start }: CoachingSessionCancellation,
  canceler: Option<string>,
  zone: string
): { key: string; text: string } {
  const when = requestTimeText(session_start, zone);
  const series = reason === CancelReason.SeriesCancelled;
  const what = series ? `recurring sessions, starting with ${when}` : `session on ${when}`;
  return {
    key: `session-cancellation:${id}`,
    text: canceler.some
      ? `${canceler.val} canceled your ${what}.`
      : `Your ${what}${series ? ", were" : " was"} canceled.`,
  };
}
