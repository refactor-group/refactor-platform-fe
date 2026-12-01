import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SeriesActionDialogs } from "@/components/ui/dashboard/series-action-dialogs";
import { defaultCoachingSessionSeries } from "@/types/coaching-session-series";
import { EntityApiError } from "@/types/entity-api-error";

const h = vi.hoisted(() => ({ isError: false as unknown, info: vi.fn(), error: vi.fn() }));

vi.mock("@/lib/api/coaching-session-series", () => ({
  useCoachingSessionSeries: () => ({
    series: defaultCoachingSessionSeries(),
    isLoading: false,
    isError: h.isError,
  }),
  useCoachingSessionSeriesMutation: () => ({ delete: vi.fn() }),
}));
vi.mock("@/lib/toast", () => ({ toast: { info: h.info, error: h.error } }));

function apiError(status: number, data: unknown = {}): EntityApiError {
  const axiosLike = Object.assign(new Error("Request failed"), {
    isAxiosError: true,
    response: { status, statusText: "Error", data },
  });
  return new EntityApiError("GET", "/coaching_session_series/ser-1", axiosLike);
}

function renderView() {
  const onClose = vi.fn();
  render(
    <SeriesActionDialogs
      action={{ kind: "view", seriesId: "ser-1" }}
      userTimezone="America/Chicago"
      relationships={[]}
      viewerId="u-1"
      onClose={onClose}
      onMutated={vi.fn()}
    />
  );
  return onClose;
}

beforeEach(() => vi.clearAllMocks());

describe("SeriesActionDialogs loading a series that's gone", () => {
  it("says a cancelled series (410) was cancelled", () => {
    h.isError = apiError(410, {
      error: "coaching_session_series_cancelled",
      details: { reason: "cancelled", cancelled_at: "2026-12-01T00:00:00Z", coaching_session_series_id: "ser-1" },
    });
    const onClose = renderView();
    expect(h.info).toHaveBeenCalledWith("This series was cancelled");
    expect(h.error).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("doesn't call a series that never existed (404) cancelled", () => {
    h.isError = apiError(404);
    const onClose = renderView();
    expect(h.info).not.toHaveBeenCalled();
    expect(h.error).toHaveBeenCalledWith("Couldn't load the series · Try again");
    expect(onClose).toHaveBeenCalled();
  });
});
