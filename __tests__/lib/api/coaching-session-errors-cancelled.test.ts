import { describe, expect, it } from "vitest";
import { CancelReason, cancelReasonOf } from "@/lib/api/coaching-session-errors";
import { EntityApiError } from "@/types/entity-api-error";
import { None, Some } from "@/types/option";

function apiError(status: number, data: unknown): EntityApiError {
  const axiosLike = Object.assign(new Error("Request failed"), {
    isAxiosError: true,
    response: { status, statusText: "Error", data },
  });
  return new EntityApiError("GET", "/coaching_sessions/s-1", axiosLike);
}

const gone = (error: string, reason: unknown) =>
  apiError(410, {
    status_code: 410,
    error,
    message: "gone",
    details: { reason, cancelled_at: "2026-11-30T12:00:00Z", coaching_session_series_id: null },
  });

describe("cancelReasonOf", () => {
  it.each([
    ["cancelled", CancelReason.Cancelled],
    ["series_cancelled", CancelReason.SeriesCancelled],
    ["rescheduled_away", CancelReason.RescheduledAway],
  ])("reads a session 410 with reason %s", (reason, expected) => {
    expect(cancelReasonOf(gone("coaching_session_cancelled", reason))).toEqual(Some(expected));
  });

  it("reads a series 410", () => {
    expect(cancelReasonOf(gone("coaching_session_series_cancelled", "cancelled"))).toEqual(
      Some(CancelReason.Cancelled)
    );
  });

  it("treats a reason it doesn't know as cancelled", () => {
    expect(cancelReasonOf(gone("coaching_session_cancelled", "archived"))).toEqual(
      Some(CancelReason.Cancelled)
    );
  });

  it("reads any 410, even one without a body, as cancelled", () => {
    expect(cancelReasonOf(apiError(410, undefined))).toEqual(Some(CancelReason.Cancelled));
  });

  it("ignores a 404, a 403, a 5xx and non-HTTP errors", () => {
    expect(cancelReasonOf(apiError(404, {}))).toEqual(None);
    expect(cancelReasonOf(apiError(403, {}))).toEqual(None);
    expect(cancelReasonOf(apiError(503, {}))).toEqual(None);
    expect(cancelReasonOf(new Error("boom"))).toEqual(None);
  });
});
