import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { SWRConfig, useSWRConfig } from "swr";
import { server } from "@/test-utils/msw-server";
import { useUserActionsByRelationship } from "@/lib/api/user-actions";
import { revalidateEndpointCaches } from "@/lib/hooks/use-sse-cache-invalidation";
import { None, Some } from "@/types/option";

vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));

const BASE = "http://localhost:4000";

const wrapper = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
);

function wireAction(id: string) {
  return {
    id,
    coaching_session_id: "s-1",
    goal_id: null,
    body: id,
    user_id: "u-1",
    status: "NotStarted",
    status_changed_at: "2026-11-01T12:00:00Z",
    due_by: "2026-11-20T12:00:00Z",
    created_at: "2026-11-01T12:00:00Z",
    updated_at: "2026-11-01T12:00:00Z",
    assignee_ids: ["u-1"],
  };
}

function serveUserActions(bodyOf: (call: number) => string = () => "") {
  const urls: URL[] = [];
  const batch = vi.fn();
  server.use(
    http.get("*/users/:id/actions", ({ request }) => {
      const url = new URL(request.url);
      urls.push(url);
      const rel = url.searchParams.get("coaching_relationship_id");
      return HttpResponse.json({ status_code: 200, data: [{ ...wireAction(`a-${rel}`), body: bodyOf(urls.length) }] });
    }),
    http.get("*/organizations/:org/coaching_relationships/actions", () => {
      batch();
      return HttpResponse.json({ status_code: 200, data: { actions_by_relationship: {} } });
    })
  );
  return { urls, batch };
}

function useHookAndMutate(ids: string[]) {
  return { hook: useUserActionsByRelationship(Some("viewer-1"), ids), mutate: useSWRConfig().mutate };
}

describe("useUserActionsByRelationship", () => {
  it("asks for each relationship's session-scoped actions and groups them", async () => {
    const { urls, batch } = serveUserActions();
    const { result } = renderHook(() => useHookAndMutate(["rel-2", "rel-1"]), { wrapper });
    await waitFor(() => expect(result.current.hook.actionsByRelationship.size).toBe(2));

    expect(urls.map((u) => [u.pathname, u.searchParams.get("scope"), u.searchParams.get("coaching_relationship_id")]).sort())
      .toEqual([
        ["/users/viewer-1/actions", "sessions", "rel-1"],
        ["/users/viewer-1/actions", "sessions", "rel-2"],
      ]);
    expect(result.current.hook.actionsByRelationship.get("rel-1")!.map((a) => a.id)).toEqual(["a-rel-1"]);
    expect(batch).not.toHaveBeenCalled();
  });

  it("refetches when an action event revalidates /actions", async () => {
    const { urls } = serveUserActions();
    const { result } = renderHook(() => useHookAndMutate(["rel-1"]), { wrapper });
    await waitFor(() => expect(urls).toHaveLength(1));

    await act(() => revalidateEndpointCaches(result.current.mutate, BASE, "/actions"));

    await waitFor(() => expect(urls).toHaveLength(2));
  });

  it("shows what a refetch returns", async () => {
    serveUserActions((call) => `call ${call}`);
    const { result } = renderHook(() => useHookAndMutate(["rel-1"]), { wrapper });
    const body = () => result.current.hook.actionsByRelationship.get("rel-1")?.[0].body;
    await waitFor(() => expect(body()).toBe("call 1"));

    await act(() => revalidateEndpointCaches(result.current.mutate, BASE, "/actions"));

    await waitFor(() => expect(body()).toBe("call 2"));
  });

  it("skips the fetch without a viewer", async () => {
    const { urls } = serveUserActions();
    const { result } = renderHook(() => useUserActionsByRelationship(None, ["rel-1"]), { wrapper });
    expect(result.current.actionsByRelationship.size).toBe(0);
    await new Promise((r) => setTimeout(r, 20));
    expect(urls).toHaveLength(0);
  });
});
