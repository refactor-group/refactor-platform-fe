import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { siteConfig } from "@/site.config";
import { useSSECacheInvalidation } from "@/lib/hooks/use-sse-cache-invalidation";

const handlers = new Map<string, () => void>();
vi.mock("@/lib/hooks/use-sse-event-handler", () => ({
  useSSEEventHandler: (_source: unknown, event: string, handler: () => void) => {
    handlers.set(event, handler);
  },
}));

const mutate = vi.fn();
vi.mock("swr", async (importOriginal) => ({
  ...(await importOriginal<typeof import("swr")>()),
  useSWRConfig: () => ({ mutate }),
}));

// Every cache key the mutate calls would revalidate, out of the given keys.
function revalidated(keys: unknown[]): unknown[] {
  return keys.filter((key) =>
    mutate.mock.calls.some(([match]) => typeof match === "function" && match(key))
  );
}

const base = siteConfig.env.backendServiceURL;

beforeEach(() => mutate.mockClear());

describe("coaching_sessions_changed", () => {
  it("refreshes sessions, series and goal progress, and nothing else", () => {
    renderHook(() => useSSECacheInvalidation(null));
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
      revalidated([week, session, series, goalProgress, relationshipProgress, goals, actions])
    ).toEqual([week, session, series, goalProgress, relationshipProgress]);
  });
});

describe("reconnect", () => {
  const sseBacked = [`${base}/coaching_sessions/s-1`, [`${base}/users/u-1/actions`, {}], [`${base}/agreements`, {}]];
  const notSseBacked = [`${base}/jwt/generate_collab_token?coaching_session_id=s-1`, `${base}/oauth_connections`, "https://elsewhere.example/thing"];

  function fakeSource(readyState: number): EventSource {
    return Object.assign(new EventTarget(), { readyState, OPEN: 1 }) as unknown as EventSource;
  }

  it("refreshes the SSE-backed caches when the stream reopens, but not on the first open", () => {
    const source = fakeSource(0);
    renderHook(() => useSSECacheInvalidation(source));
    mutate.mockClear();

    source.dispatchEvent(new Event("open"));
    expect(mutate).not.toHaveBeenCalled();

    source.dispatchEvent(new Event("open"));
    expect(revalidated([...sseBacked, ...notSseBacked])).toEqual(sseBacked);
  });

  it("resyncs on the first open it sees when the stream was already open at mount", () => {
    const source = fakeSource(1);
    renderHook(() => useSSECacheInvalidation(source));
    mutate.mockClear();

    source.dispatchEvent(new Event("open"));
    expect(revalidated(sseBacked)).toEqual(sseBacked);
  });
});
