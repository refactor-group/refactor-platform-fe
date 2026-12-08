import { describe, it, expect, vi, beforeEach } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { SWRConfig, type Cache } from "swr";
import {
  relationshipActionsUrl,
  useBatchRelationshipActions,
  useBatchRelationshipActionsGrouped,
  useForgetActionsOnOrganizationChange,
  type RelationshipActionsParams,
} from "@/lib/api/relationship-actions";
import { sessionGuard } from "@/lib/auth/session-guard";
import {
  AssigneeScope,
  UserActionsAssigneeFilter,
} from "@/types/assigned-actions";

vi.mock("@/lib/auth/session-guard", () => ({
  sessionGuard: { get: vi.fn() },
}));

describe("relationshipActionsUrl", () => {
  const orgId = "org-123";
  const relId = "rel-456";

  it("includes assignee param in single-relationship URL (regression: was previously dropped)", () => {
    const params = {
      assignee: AssigneeScope.Coachee,
      assignee_filter: UserActionsAssigneeFilter.Assigned,
    };

    const batchUrl = relationshipActionsUrl(orgId, params);
    const singleUrl = relationshipActionsUrl(orgId, {
      ...params,
      coaching_relationship_id: relId,
    });

    // Both paths must include assignee=coachee so the backend filters
    // to coachee-only actions. The single-relationship path previously
    // used sharedQueryString which omitted the assignee param, causing
    // both "My Actions" and "Coachee Actions" to show identical results.
    expect(batchUrl).toContain("assignee=coachee");
    expect(singleUrl).toContain("assignee=coachee");
  });

  it("supports assignee=coach for My Actions path", () => {
    const params = {
      assignee: AssigneeScope.Coach,
      assignee_filter: UserActionsAssigneeFilter.Assigned,
    };

    const batchUrl = relationshipActionsUrl(orgId, params);
    const singleUrl = relationshipActionsUrl(orgId, {
      ...params,
      coaching_relationship_id: relId,
    });

    expect(batchUrl).toContain("assignee=coach");
    expect(singleUrl).toContain("assignee=coach");
  });
});

describe("useForgetActionsOnOrganizationChange", () => {
  const params = { assignee_filter: UserActionsAssigneeFilter.Assigned };
  // SWR keeps the original key on each entry (`_k`); filter mutations match on it.
  const seeded = (key: string, data: unknown) =>
    [key, { data, _k: key, error: undefined, isValidating: false, isLoading: false }] as const;

  it("forgets the action lists of the organization left, and only those", () => {
    const cache = new Map<string, unknown>([
      seeded(relationshipActionsUrl("org-a", params), ["a"]),
      seeded(relationshipActionsUrl("org-a", { ...params, coaching_relationship_id: "rel-1" }), ["a1"]),
      seeded(relationshipActionsUrl("org-b", params), ["b"]),
      seeded("https://example.test/organizations/org-a", { id: "org-a" }),
    ]);
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(SWRConfig, { value: { provider: () => cache as Cache } }, children);

    const { rerender } = renderHook(
      ({ orgId }) => useForgetActionsOnOrganizationChange(orgId),
      { wrapper, initialProps: { orgId: "org-a" as string | null } }
    );
    rerender({ orgId: "org-b" });

    const dataAt = (key: string) => (cache.get(key) as { data: unknown } | undefined)?.data;
    return waitFor(() => {
      expect(dataAt(relationshipActionsUrl("org-a", params))).toBeUndefined();
      expect(
        dataAt(relationshipActionsUrl("org-a", { ...params, coaching_relationship_id: "rel-1" }))
      ).toBeUndefined();
      expect(dataAt(relationshipActionsUrl("org-b", params))).toEqual(["b"]);
      expect(dataAt("https://example.test/organizations/org-a")).toEqual({ id: "org-a" });
    });
  });
});

describe("useBatchRelationshipActions and useBatchRelationshipActionsGrouped", () => {
  const get = vi.mocked(sessionGuard.get);
  const wire = (id: string) => ({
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
  });
  const batchParams: RelationshipActionsParams = { assignee: "u-1" };
  const singleParams: RelationshipActionsParams = { coaching_relationship_id: "r1" };
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(SWRConfig, { value: { provider: () => new Map(), dedupingInterval: 60_000 } }, children);

  function renderBoth(params: RelationshipActionsParams) {
    return renderHook(
      () => ({
        flat: useBatchRelationshipActions("org-1", params),
        grouped: useBatchRelationshipActionsGrouped("org-1", params),
      }),
      { wrapper }
    );
  }

  beforeEach(() => {
    get.mockReset();
  });

  it("groups the batch response by relationship and flattens it in response order", async () => {
    get.mockResolvedValue({
      data: { data: { actions_by_relationship: { r1: [wire("a"), wire("b")], r2: [wire("c")] } } },
    });
    const { result } = renderBoth(batchParams);
    await waitFor(() => expect(result.current.flat.actions).toHaveLength(3));

    const grouped = result.current.grouped.actionsByRelationship;
    expect([...grouped.keys()]).toEqual(["r1", "r2"]);
    expect(grouped.get("r1")!.map((a) => a.id)).toEqual(["a", "b"]);
    expect(grouped.get("r2")!.map((a) => a.id)).toEqual(["c"]);
    expect(grouped.get("r1")![0].due_by.some).toBe(true);
    expect(result.current.flat.actions.map((a) => a.id)).toEqual(["a", "b", "c"]);
  });

  it("gives the single-relationship list flat and as one group", async () => {
    get.mockResolvedValue({ data: { data: [wire("a"), wire("b")] } });
    const { result } = renderBoth(singleParams);
    await waitFor(() => expect(result.current.flat.actions).toHaveLength(2));

    expect(result.current.flat.actions.map((a) => a.id)).toEqual(["a", "b"]);
    const grouped = result.current.grouped.actionsByRelationship;
    expect([...grouped.keys()]).toEqual(["r1"]);
    expect(grouped.get("r1")!.map((a) => a.id)).toEqual(["a", "b"]);
  });

  it("makes one request for both hooks", async () => {
    get.mockResolvedValue({ data: { data: { actions_by_relationship: { r1: [wire("a")] } } } });
    const { result } = renderBoth(batchParams);
    await waitFor(() => expect(result.current.grouped.actionsByRelationship.size).toBe(1));

    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(relationshipActionsUrl("org-1", batchParams));
  });
});
