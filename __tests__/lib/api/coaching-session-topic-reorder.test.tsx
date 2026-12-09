import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { SWRConfig, useSWRConfig, type Cache } from "swr";
import { useCoachingSessionTopicWrites } from "@/lib/api/coaching-session-topics";
import { defaultCoachingSessionTopic, type CoachingSessionTopic } from "@/types/coaching-session-topic";

const h = vi.hoisted(() => ({ patch: vi.fn() }));

vi.mock("@/lib/auth/session-guard", () => ({ sessionGuard: { patch: h.patch } }));
vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:3000" } },
}));

const TOPICS_URL = "http://localhost:3000/coaching_sessions/s1/topics";
const topic = (id: string): CoachingSessionTopic => ({ ...defaultCoachingSessionTopic(), id, coaching_session_id: "s1" });
const CACHED = [topic("t1"), topic("t2"), topic("t3")];

function deferred() {
  let resolve: (value: unknown) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup() {
  const cache = new Map() as unknown as Cache;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SWRConfig value={{ provider: () => cache, dedupingInterval: 0 }}>{children}</SWRConfig>
  );
  const { result } = renderHook(() => ({ writes: useCoachingSessionTopicWrites(), mutate: useSWRConfig().mutate }), {
    wrapper,
  });
  const ids = () => {
    const key = [...(cache as unknown as Map<string, unknown>).keys()].find((k) => k.includes(TOPICS_URL));
    const data = key === undefined ? undefined : (cache.get(key)?.data as CoachingSessionTopic[] | undefined);
    return data?.map((t) => t.id);
  };
  const seed = () =>
    act(async () => {
      await result.current.mutate([TOPICS_URL, "s1"], CACHED, { revalidate: false });
    });
  return { writes: () => result.current.writes, ids, seed };
}

describe("useCoachingSessionTopicWrites reorder", () => {
  beforeEach(() => h.patch.mockReset());

  it("shows the new order before the request resolves, then keeps the server's list", async () => {
    const { writes, ids, seed } = setup();
    await seed();
    expect(ids()).toEqual(["t1", "t2", "t3"]);

    const request = deferred();
    h.patch.mockReturnValueOnce(request.promise);
    let done: Promise<unknown> = Promise.resolve();
    act(() => {
      done = writes().reorder("s1", ["t3", "t1", "t2"]);
    });
    expect(ids()).toEqual(["t3", "t1", "t2"]);
    expect(h.patch).toHaveBeenLastCalledWith(`${TOPICS_URL}/reorder`, { ordered_ids: ["t3", "t1", "t2"] });

    await act(async () => {
      request.resolve({ data: { data: [topic("t3"), topic("t2"), topic("t1")] } });
      await done;
    });
    expect(ids()).toEqual(["t3", "t2", "t1"]);
  });

  it("rolls back to the cached order when the request fails", async () => {
    const { writes, ids, seed } = setup();
    await seed();

    const request = deferred();
    h.patch.mockReturnValueOnce(request.promise);
    let done: Promise<unknown> = Promise.resolve();
    act(() => {
      done = writes().reorder("s1", ["t2", "t3", "t1"]);
    });
    expect(ids()).toEqual(["t2", "t3", "t1"]);

    await act(async () => {
      request.reject(new Error("boom"));
      await expect(done).rejects.toThrow("boom");
    });
    expect(ids()).toEqual(["t1", "t2", "t3"]);
  });
});
