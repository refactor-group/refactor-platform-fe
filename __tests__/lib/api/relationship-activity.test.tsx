import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { http, HttpResponse } from "msw";
import { server } from "@/test-utils/msw-server";
import { RelationshipActivityApi, useRelationshipActivity } from "@/lib/api/relationship-activity";

vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));

const URL = "http://localhost:4000/organizations/org-1/coaching_relationships/rel-1/activity";
const LAST_ACTIVE = "2026-12-18T21:58:51Z";

const ok = (data: unknown) => HttpResponse.json({ status_code: 200, data });

const fresh = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
);

describe("RelationshipActivityApi.get", () => {
  it("GETs the relationship's activity and parses it", async () => {
    const requested = vi.fn();
    server.use(
      http.get(URL, ({ request }) => {
        requested(request.url);
        return ok({ user_id: "u2", last_active_at: LAST_ACTIVE });
      })
    );
    const activity = await RelationshipActivityApi.get("org-1", "rel-1");
    expect(requested).toHaveBeenCalledWith(URL);
    expect(activity.user_id).toBe("u2");
    expect(activity.last_active_at.some && activity.last_active_at.val.toMillis()).toBe(
      Date.parse(LAST_ACTIVE)
    );
  });

  it("throws on a malformed payload", async () => {
    server.use(http.get(URL, () => ok({ last_active_at: LAST_ACTIVE })));
    await expect(RelationshipActivityApi.get("org-1", "rel-1")).rejects.toThrow();
  });
});

describe("useRelationshipActivity", () => {
  it("makes no request while closed, and fetches once opened", async () => {
    const requested = vi.fn();
    server.use(
      http.get(URL, () => {
        requested();
        return ok({ user_id: "u2", last_active_at: null });
      })
    );
    const { result, rerender } = renderHook(
      ({ open }) => useRelationshipActivity("org-1", "rel-1", open),
      { wrapper: fresh, initialProps: { open: false } }
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(requested).not.toHaveBeenCalled();
    expect(result.current).toEqual({ kind: "loading" });

    rerender({ open: true });
    await waitFor(() => expect(result.current.kind).toBe("loaded"));
    expect(requested).toHaveBeenCalledOnce();
    if (result.current.kind !== "loaded") throw new Error("expected loaded");
    expect(result.current.activity.last_active_at.none).toBe(true);
  });

  it("refetches on each open, showing the cached value meanwhile", async () => {
    let lastActive: string | null = null;
    const requested = vi.fn();
    server.use(
      http.get(URL, () => {
        requested();
        return ok({ user_id: "u2", last_active_at: lastActive });
      })
    );
    const { result, rerender } = renderHook(
      ({ open }) => useRelationshipActivity("org-1", "rel-1", open),
      { wrapper: fresh, initialProps: { open: true } }
    );
    await waitFor(() => expect(result.current.kind).toBe("loaded"));

    rerender({ open: false });
    lastActive = LAST_ACTIVE;
    rerender({ open: true });
    expect(result.current.kind).toBe("loaded");
    await waitFor(() => expect(requested).toHaveBeenCalledTimes(2));
    await waitFor(() => {
      if (result.current.kind !== "loaded") throw new Error("expected loaded");
      expect(result.current.activity.last_active_at.some).toBe(true);
    });
  });

  it("reports failed on a 500", async () => {
    server.use(http.get(URL, () => HttpResponse.json({ status_code: 500 }, { status: 500 })));
    const { result } = renderHook(() => useRelationshipActivity("org-1", "rel-1", true), {
      wrapper: fresh,
    });
    await waitFor(() => expect(result.current).toEqual({ kind: "failed" }));
  });
});
