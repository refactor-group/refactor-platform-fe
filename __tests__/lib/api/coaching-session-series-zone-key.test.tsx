import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { SWRConfig, useSWRConfig } from "swr";
import { useCoachingSessionSeries } from "@/lib/api/coaching-session-series";
import { revalidateEndpointCaches } from "@/lib/hooks/use-sse-cache-invalidation";
import { siteConfig } from "@/site.config";
import { Frequency, untilDateToUtcDateTime } from "@/types/recurrence";
import { server } from "@/test-utils/msw-server";

vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));

const CHICAGO = "America/Chicago";
const LISBON = "Europe/Lisbon";
// The end of January 15 in Chicago is already January 16 in Lisbon.
const UNTIL = untilDateToUtcDateTime("2027-01-15", CHICAGO);

const SERIES = {
  series: {
    id: "series-1",
    coaching_relationship_id: "rel-1",
    created_by_user_id: "user-1",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    rule: {
      start_at: "2027-01-04T15:00:00",
      duration_minutes: 50,
      timezone: CHICAGO,
      recurrence: { frequency: Frequency.Daily, interval: 1, until: UNTIL },
    },
  },
  sessions: [],
};

let fetches = 0;

function serveSeries() {
  server.use(
    http.get("*/coaching_session_series/:id", () => {
      fetches += 1;
      return HttpResponse.json({ status_code: 200, data: SERIES });
    })
  );
}

/** One cache shared by every hook a test mounts. */
function sharedCache() {
  const cache = new Map();
  return function SharedCache({ children }: { children: ReactNode }) {
    return <SWRConfig value={{ provider: () => cache, dedupingInterval: 0 }}>{children}</SWRConfig>;
  };
}

const untilOf = (series: ReturnType<typeof useCoachingSessionSeries>["series"]) =>
  series.rule.recurrence.until.some ? series.rule.recurrence.until.val : "none";

async function mountIn(zone: string, wrapper: ReturnType<typeof sharedCache>) {
  const hook = renderHook(() => useCoachingSessionSeries("series-1", zone), { wrapper });
  await waitFor(() => expect(hook.result.current.series.id).toBe("series-1"));
  return hook;
}

beforeEach(() => {
  fetches = 0;
  serveSeries();
});

describe("useCoachingSessionSeries keyed by zone", () => {
  it.each([
    [CHICAGO, LISBON],
    [LISBON, CHICAGO],
  ])("reads the end date in each hook's own zone, %s mounted first", async (first, second) => {
    const wrapper = sharedCache();
    const one = await mountIn(first, wrapper);
    const two = await mountIn(second, wrapper);

    const until = { [first]: untilOf(one.result.current.series), [second]: untilOf(two.result.current.series) };
    expect(until).toEqual({ [CHICAGO]: "2027-01-15", [LISBON]: "2027-01-16" });
  });

  it("revalidates when the series endpoint's caches are invalidated", async () => {
    const wrapper = sharedCache();
    const { result } = renderHook(
      () => ({ series: useCoachingSessionSeries("series-1", CHICAGO), mutate: useSWRConfig().mutate }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.series.series.id).toBe("series-1"));
    expect(fetches).toBe(1);

    await act(() =>
      revalidateEndpointCaches(result.current.mutate, siteConfig.env.backendServiceURL, "/coaching_session_series")
    );

    expect(fetches).toBe(2);
  });
});
