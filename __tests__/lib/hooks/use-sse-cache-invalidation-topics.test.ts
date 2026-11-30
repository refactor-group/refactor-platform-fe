import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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

describe("topics_changed", () => {
  it("refreshes the session lists that carry topic counts, as well as the topic lists", () => {
    renderHook(() => useSSECacheInvalidation(null));
    mutate.mockClear();
    handlers.get("topics_changed")!();
    const base = siteConfig.env.backendServiceURL;
    const week = [`${base}/users/u-1/coaching_sessions`, { from_date: "2026-08-17", include: "topics" }];
    const topics = `${base}/coaching_sessions/s-1/topics`;
    const actions = `${base}/users/u-1/actions`;
    expect(revalidated([week, topics, actions])).toEqual([week, topics]);
  });
});

describe("coaching_relationship_kind_changed", () => {
  it("refreshes relationships, sessions, suggestions and actions, and nothing else", () => {
    renderHook(() => useSSECacheInvalidation(null));
    mutate.mockClear();
    handlers.get("coaching_relationship_kind_changed")!();
    const base = siteConfig.env.backendServiceURL;
    const relationships = `${base}/organizations/o-1/coaching_relationships`;
    const sessions = [`${base}/users/u-1/coaching_sessions`, { from_date: "2026-08-17" }];
    const suggestions = `${base}/coaching_sessions/s-1/transcript_suggestions`;
    const actions = `${base}/users/u-1/actions`;
    const goals = `${base}/goals`;
    expect(revalidated([relationships, sessions, suggestions, actions, goals])).toEqual([
      relationships,
      sessions,
      suggestions,
      actions,
    ]);
  });
});

describe("meeting_recording_updated", () => {
  it("refreshes the session's recording, so the other participant's button shows it started", () => {
    renderHook(() => useSSECacheInvalidation(null));
    mutate.mockClear();
    handlers.get("meeting_recording_updated")!();
    const base = siteConfig.env.backendServiceURL;
    const recording = `${base}/coaching_sessions/s-1/meeting_recording`;
    const relationships = `${base}/organizations/o-1/coaching_relationships`;
    expect(revalidated([recording, relationships])).toEqual([recording]);
  });
});

describe("coaching_sessions_changed", () => {
  it("refreshes sessions, series and goal progress, and nothing else", () => {
    renderHook(() => useSSECacheInvalidation(null));
    mutate.mockClear();
    handlers.get("coaching_sessions_changed")!();
    const base = siteConfig.env.backendServiceURL;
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
  const base = siteConfig.env.backendServiceURL;
  const backendKeys = [`${base}/coaching_sessions/s-1`, [`${base}/users/u-1/actions`, {}]];
  const otherKey = "https://elsewhere.example/thing";

  it("refreshes every backend cache when the stream reopens, but not on the first open", () => {
    const source = new EventTarget() as EventSource;
    renderHook(() => useSSECacheInvalidation(source));
    mutate.mockClear();

    source.dispatchEvent(new Event("open"));
    expect(mutate).not.toHaveBeenCalled();

    source.dispatchEvent(new Event("open"));
    expect(revalidated([...backendKeys, otherKey])).toEqual(backendKeys);
  });
});
