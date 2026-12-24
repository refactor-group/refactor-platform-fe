import { describe, expect, it } from "vitest";
import { CancelReason } from "@/lib/api/coaching-session-errors";
import { cancellationMessage } from "@/lib/coaching-session-cancellation";
import type { CoachingSessionCancellation } from "@/types/coaching-session-cancellation";
import { None, Some } from "@/types/option";

const canceled = (reason: CancelReason): CoachingSessionCancellation => ({
  id: "c-1",
  coaching_relationship_id: "rel-1",
  cancelled_by_user_id: "user-1",
  reason,
  session_start: "2026-01-08T21:00:00",
});
const { Cancelled, SeriesCancelled } = CancelReason;

describe("cancellationMessage", () => {
  it.each([
    [Cancelled, Some("Jim"), "America/Chicago", "Jim canceled your session on Thu, Jan 8 at 3:00 PM."],
    [Cancelled, Some("Jim"), "Asia/Tokyo", "Jim canceled your session on Fri, Jan 9 at 6:00 AM."],
    [Cancelled, None, "America/Chicago", "Your session on Thu, Jan 8 at 3:00 PM was canceled."],
    [SeriesCancelled, Some("Jim"), "America/Chicago", "Jim canceled your recurring sessions, starting with Thu, Jan 8 at 3:00 PM."],
    [SeriesCancelled, None, "America/Chicago", "Your recurring sessions, starting with Thu, Jan 8 at 3:00 PM, were canceled."],
  ])("%s, by %o, in %s", (reason, canceler, zone, text) => {
    const message = cancellationMessage(canceled(reason), canceler, zone);
    expect(message.text.replaceAll("\u00a0", " ")).toBe(text);
    expect(message.key).toBe("session-cancellation:c-1");
  });
});
