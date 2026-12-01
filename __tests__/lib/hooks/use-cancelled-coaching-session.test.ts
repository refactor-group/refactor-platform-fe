import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CancelReason } from "@/lib/api/coaching-session-errors";
import { useCancelledCoachingSession } from "@/lib/hooks/use-cancelled-coaching-session";
import { EntityApiError } from "@/types/entity-api-error";
import { None, Some, type Option } from "@/types/option";

function apiError(status: number, data: unknown = {}): EntityApiError {
  const axiosLike = Object.assign(new Error("Request failed"), {
    isAxiosError: true,
    response: { status, statusText: "Error", data },
  });
  return new EntityApiError("GET", "/coaching_sessions/s-1", axiosLike);
}

const GONE = apiError(410, {
  error: "coaching_session_cancelled",
  details: { reason: "series_cancelled", cancelled_at: "2026-11-30T12:00:00Z", coaching_session_series_id: "ser-1" },
});

function renderLatch() {
  return renderHook(({ id, error }: { id: Option<string>; error: unknown }) =>
    useCancelledCoachingSession(id, error), {
    initialProps: { id: Some("s-1") as Option<string>, error: false as unknown },
  });
}

describe("useCancelledCoachingSession", () => {
  it("is None until the session answers 410", () => {
    const { result, rerender } = renderLatch();
    expect(result.current).toEqual(None);
    rerender({ id: Some("s-1"), error: GONE });
    expect(result.current).toEqual(Some(CancelReason.SeriesCancelled));
  });

  it("stays cancelled through a later 5xx or a recovered read", () => {
    const { result, rerender } = renderLatch();
    rerender({ id: Some("s-1"), error: GONE });
    rerender({ id: Some("s-1"), error: apiError(503) });
    expect(result.current).toEqual(Some(CancelReason.SeriesCancelled));
    rerender({ id: Some("s-1"), error: false });
    expect(result.current).toEqual(Some(CancelReason.SeriesCancelled));
  });

  it("starts over for another session", () => {
    const { result, rerender } = renderLatch();
    rerender({ id: Some("s-1"), error: GONE });
    rerender({ id: Some("s-2"), error: false });
    expect(result.current).toEqual(None);
  });
});
