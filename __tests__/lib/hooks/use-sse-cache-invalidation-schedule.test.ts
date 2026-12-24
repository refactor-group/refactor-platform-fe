import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { siteConfig } from "@/site.config";
import { useRefreshCoachingSessions, useSSECacheInvalidation } from "@/lib/hooks/use-sse-cache-invalidation";

const handlers = new Map<string, () => void>();
vi.mock("@/lib/hooks/use-sse-event-handler", () => ({
  useSSEEventHandler: (_source: unknown, event: string, handler: () => void) => {
    handlers.set(event, handler);
  },
}));

const mutate = vi.fn();
// What useSWRConfig hands out; a test can swap in a new identity.
let boundMutate: (...args: unknown[]) => unknown = mutate;
vi.mock("swr", async (importOriginal) => ({
  ...(await importOriginal<typeof import("swr")>()),
  useSWRConfig: () => ({ mutate: boundMutate }),
}));

// Every cache key the mutate calls would revalidate, out of the given keys.
function revalidated(keys: unknown[]): unknown[] {
  return keys.filter((key) =>
    mutate.mock.calls.some(([match]) => typeof match === "function" && match(key))
  );
}

const base = siteConfig.env.backendServiceURL;
const requests = [`${base}/users/u-1/coaching_session_requests`, { organization_id: "o-1" }];
const cancellations = [`${base}/users/u-1/coaching_session_cancellations`, { organization_id: "o-1" }];
const busyTimes = `${base}/users/u-1/busy_times?from=2026-08-01T05%3A00%3A00&except_session_id=s-1`;

beforeEach(() => mutate.mockClear());

describe("coaching_sessions_changed", () => {
  it("refreshes sessions, busy times, series, session requests, cancellations and goal progress, and nothing else", () => {
    renderHook(() => useSSECacheInvalidation(null, 0));
    mutate.mockClear();
    handlers.get("coaching_sessions_changed")!();
    const week = [`${base}/users/u-1/coaching_sessions`, { from_date: "2026-08-17" }];
    const session = `${base}/coaching_sessions/s-1`;
    const series = `${base}/coaching_session_series/ser-1`;
    const goalProgress = `${base}/goals/g-1/progress`;
    const relationshipProgress = `${base}/organizations/o-1/coaching_relationships/r-1/goal_progress?status=active`;
    const goals = `${base}/goals`;
    const actions = `${base}/users/u-1/actions`;
    expect(
      revalidated([week, session, busyTimes, series, requests, cancellations, goalProgress, relationshipProgress, goals, actions])
    ).toEqual([week, session, busyTimes, series, requests, cancellations, goalProgress, relationshipProgress]);
  });
});

it("coaching_relationship_kind_changed refreshes session requests", () => {
  renderHook(() => useSSECacheInvalidation(null, 0));
  handlers.get("coaching_relationship_kind_changed")!();
  expect(revalidated([requests])).toEqual([requests]);
});

it("useRefreshCoachingSessions refreshes sessions and session requests", async () => {
  const { result } = renderHook(() => useRefreshCoachingSessions());
  await result.current();
  const session = `${base}/coaching_sessions/s-1`;
  expect(revalidated([session, requests, `${base}/goals`])).toEqual([session, requests]);
});

describe("reconnect", () => {
  const sseBacked = [
    `${base}/coaching_sessions/s-1`,
    busyTimes,
    requests,
    cancellations,
    [`${base}/users/u-1/actions`, {}],
    [`${base}/agreements`, {}],
  ];
  const notSseBacked = [`${base}/jwt/generate_collab_token?coaching_session_id=s-1`, `${base}/oauth_connections`, "https://elsewhere.example/thing"];

  function renderWithReconnects() {
    const view = renderHook(({ reconnects }) => useSSECacheInvalidation(null, reconnects), {
      initialProps: { reconnects: 0 },
    });
    mutate.mockClear();
    return view;
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("refreshes the SSE-backed caches within 2s of a reconnect, and not before one", () => {
    const { rerender } = renderWithReconnects();
    vi.advanceTimersByTime(2000);
    expect(mutate).not.toHaveBeenCalled();

    rerender({ reconnects: 1 });
    vi.advanceTimersByTime(2000);
    expect(revalidated([...sseBacked, ...notSseBacked])).toEqual(sseBacked);
  });

  it("waits a random delay before refreshing", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { rerender } = renderWithReconnects();

    rerender({ reconnects: 1 });
    vi.advanceTimersByTime(999);
    expect(mutate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revalidated(sseBacked)).toEqual(sseBacked);
  });

  it("refreshes once, on the first reconnect's schedule, when another lands inside the delay", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { rerender } = renderWithReconnects();

    rerender({ reconnects: 1 });
    vi.advanceTimersByTime(800);
    rerender({ reconnects: 2 });
    vi.advanceTimersByTime(200);
    expect(mutate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("refreshes again for a reconnect after the last refresh ran", () => {
    const { rerender } = renderWithReconnects();
    rerender({ reconnects: 1 });
    vi.advanceTimersByTime(2000);
    rerender({ reconnects: 2 });
    vi.advanceTimersByTime(2000);
    expect(mutate).toHaveBeenCalledTimes(2);
  });

  it("doesn't refresh again when mutate changes identity but the count doesn't", () => {
    const { rerender } = renderWithReconnects();
    rerender({ reconnects: 1 });
    vi.advanceTimersByTime(2000);
    boundMutate = (...args) => mutate(...args);
    rerender({ reconnects: 1 });
    boundMutate = mutate;
    vi.advanceTimersByTime(2000);
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("drops a pending refresh on unmount", () => {
    const { rerender, unmount } = renderWithReconnects();
    rerender({ reconnects: 1 });
    unmount();
    vi.advanceTimersByTime(2000);
    expect(mutate).not.toHaveBeenCalled();
  });
});
