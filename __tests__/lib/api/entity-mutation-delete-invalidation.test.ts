import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { EntityApi } from "@/lib/api/entity-api";

const h = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("swr", async (importOriginal) => ({
  ...(await importOriginal<typeof import("swr")>()),
  useSWRConfig: () => ({ mutate: h.mutate }),
}));

const BASE = "http://api/coaching_session_series";
const matcherFrom = (call: unknown[]) => call[0] as (key: unknown) => boolean;

describe("useEntityMutation delete", () => {
  beforeEach(() => h.mutate.mockReset());

  it("drops the deleted entity's keys without refetching and revalidates the rest", async () => {
    const { result } = renderHook(() =>
      EntityApi.useEntityMutation(BASE, { delete: () => Promise.resolve({}) })
    );
    await result.current.delete("s-1");

    const [drop, revalidate] = h.mutate.mock.calls;
    const dropped = matcherFrom(drop);
    expect(dropped(`${BASE}/s-1`)).toBe(true);
    expect(dropped(`${BASE}/s-1/sessions`)).toBe(true);
    expect(dropped(`${BASE}/s-10`)).toBe(false);
    expect(drop.slice(1)).toEqual([undefined, { revalidate: false }]);

    const revalidated = matcherFrom(revalidate);
    expect(revalidated(`${BASE}/s-1`)).toBe(false);
    expect(revalidated(`${BASE}/s-2`)).toBe(true);
    expect(revalidated([BASE, { coaching_relationship_id: "r-1" }])).toBe(true);
  });

  it("drops a tuple key for the deleted entity too", async () => {
    const { result } = renderHook(() =>
      EntityApi.useEntityMutation(BASE, { delete: () => Promise.resolve({}) })
    );
    await result.current.delete("s-1");

    const [drop, revalidate] = h.mutate.mock.calls;
    expect(matcherFrom(drop)([`${BASE}/s-1`, "America/Chicago"])).toBe(true);
    expect(matcherFrom(revalidate)([`${BASE}/s-1`, "America/Chicago"])).toBe(false);
    expect(matcherFrom(revalidate)([`${BASE}/s-2`, "America/Chicago"])).toBe(true);
  });

  it("revalidates every base-url key after a non-delete mutation", async () => {
    const { result } = renderHook(() =>
      EntityApi.useEntityMutation(BASE, { update: () => Promise.resolve({}) })
    );
    await result.current.update("s-1", {});

    expect(h.mutate).toHaveBeenCalledTimes(1);
    expect(matcherFrom(h.mutate.mock.calls[0])(`${BASE}/s-1`)).toBe(true);
  });
});
