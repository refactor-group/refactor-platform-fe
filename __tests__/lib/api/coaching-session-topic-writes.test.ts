import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useCoachingSessionTopicWrites } from "@/lib/api/coaching-session-topics";

const h = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("swr", async (importOriginal) => ({
  ...(await importOriginal<typeof import("swr")>()),
  useSWRConfig: () => ({ mutate: h.mutate }),
}));
vi.mock("@/lib/api/entity-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/entity-api")>();
  return {
    ...actual,
    EntityApi: {
      ...actual.EntityApi,
      createFn: vi.fn().mockResolvedValue({}),
      updateFn: vi.fn().mockResolvedValue({}),
      deleteFn: vi.fn().mockResolvedValue({}),
    },
  };
});
vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:3000" } },
}));

const TOPICS = (id: string) => `http://localhost:3000/coaching_sessions/${id}/topics`;
const OTHER_KEYS = [TOPICS("s2"), [TOPICS("s2"), {}], "http://localhost:3000/coaching_sessions/s1"];

function revalidated(callIndex = 0): (key: unknown) => boolean {
  return h.mutate.mock.calls[callIndex][0];
}

describe("useCoachingSessionTopicWrites", () => {
  beforeEach(() => h.mutate.mockReset());

  it.each([
    ["create", (w: ReturnType<typeof useCoachingSessionTopicWrites>) => w.create("s1", "Budget")],
    ["update", (w: ReturnType<typeof useCoachingSessionTopicWrites>) => w.update("s1", "t1", { body: "Budget" })],
  ])("%s revalidates the topics of the session it was called with", async (_name, call) => {
    const { result } = renderHook(() => useCoachingSessionTopicWrites());
    await act(async () => {
      await call(result.current);
    });
    expect(h.mutate).toHaveBeenCalledTimes(1);
    const matches = revalidated();
    expect(matches(TOPICS("s1"))).toBe(true);
    expect(matches([TOPICS("s1"), {}])).toBe(true);
    OTHER_KEYS.forEach((key) => expect(matches(key)).toBe(false));
  });

  it("delete drops the topic's own keys and revalidates the rest of that session's topics", async () => {
    const { result } = renderHook(() => useCoachingSessionTopicWrites());
    await act(async () => {
      await result.current.delete("s1", "t1");
    });
    expect(h.mutate).toHaveBeenCalledTimes(2);
    expect(h.mutate.mock.calls[0].slice(1)).toEqual([undefined, { revalidate: false }]);
    expect(revalidated(0)(`${TOPICS("s1")}/t1`)).toBe(true);
    const matches = revalidated(1);
    expect(matches(TOPICS("s1"))).toBe(true);
    expect(matches(`${TOPICS("s1")}/t1`)).toBe(false);
    OTHER_KEYS.forEach((key) => expect(matches(key)).toBe(false));
  });
});
