import { describe, expect, it } from "vitest";
import { CancelReason } from "@/lib/api/coaching-session-errors";
import { cancelledSessionMessage, latchCancelled } from "@/lib/coaching-session-page-state";
import { None, Some } from "@/types/option";

describe("latchCancelled", () => {
  it("latches a 410's reason for the session", () => {
    expect(latchCancelled(None, "s-1", Some(CancelReason.Cancelled))).toEqual(
      Some({ id: "s-1", reason: CancelReason.Cancelled })
    );
  });

  it("keeps the latch when a later read fails some other way", () => {
    const latched = latchCancelled(None, "s-1", Some(CancelReason.SeriesCancelled));
    expect(latchCancelled(latched, "s-1", None)).toBe(latched);
  });

  it("drops the latch for a different session", () => {
    const latched = latchCancelled(None, "s-1", Some(CancelReason.Cancelled));
    expect(latchCancelled(latched, "s-2", None)).toEqual(None);
  });
});

describe("cancelledSessionMessage", () => {
  it("names each cause", () => {
    expect(cancelledSessionMessage(CancelReason.Cancelled)).toBe("This session was cancelled.");
    expect(cancelledSessionMessage(CancelReason.SeriesCancelled)).toBe(
      "This session's series was cancelled."
    );
    expect(cancelledSessionMessage(CancelReason.RescheduledAway)).toBe(
      "This session was removed when its series was rescheduled."
    );
  });
});
