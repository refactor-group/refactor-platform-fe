import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { DateTime } from "ts-luxon";
import { EntityApi } from "@/lib/api/entity-api";
import { useMemberActivity } from "@/lib/api/organizations/user-activity";
import type { MemberActivity } from "@/types/member-activity";
import { None, Some } from "@/types/option";

vi.mock("@/lib/api/entity-api", () => ({ EntityApi: { useEntityList: vi.fn(), listFn: vi.fn() } }));

const activity: MemberActivity = {
  user_id: "u1",
  last_active_at: Some(DateTime.fromISO("2026-12-19T14:00:00Z")),
  last_login_at: None,
};

function listReturns(state: { entities?: MemberActivity[]; isLoading?: boolean; isError?: unknown }) {
  const refresh = vi.fn().mockResolvedValue(undefined);
  vi.mocked(EntityApi.useEntityList).mockReturnValue({
    entities: state.entities ?? [],
    isLoading: state.isLoading ?? false,
    isError: state.isError,
    refresh,
  });
  return refresh;
}

describe("useMemberActivity", () => {
  it("reads the organization's activity", () => {
    listReturns({ isLoading: true });
    renderHook(() => useMemberActivity("org-1"));
    expect(EntityApi.useEntityList).toHaveBeenCalledWith(
      expect.stringContaining("/organizations/org-1/user_activity"),
      expect.any(Function),
      { organizationId: "org-1" }
    );
  });

  it("is loading until the read finishes", () => {
    listReturns({ isLoading: true });
    expect(renderHook(() => useMemberActivity("org-1")).result.current).toEqual({ kind: "loading" });
  });

  it("is loaded with each member's activity by user id", () => {
    listReturns({ entities: [activity] });
    const state = renderHook(() => useMemberActivity("org-1")).result.current;
    expect(state).toEqual({ kind: "loaded", byUser: new Map([["u1", activity]]) });
  });

  it("fails with a retry that reads again", () => {
    const refresh = listReturns({ isError: new Error("403") });
    const state = renderHook(() => useMemberActivity("org-1")).result.current;
    if (state.kind !== "failed") throw new Error("expected failed");
    state.retry();
    expect(refresh).toHaveBeenCalledOnce();
  });
});
