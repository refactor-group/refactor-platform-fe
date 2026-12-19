import { describe, expect, it, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { DateTime } from "ts-luxon";
import { MemberContainer } from "@/components/ui/members/member-container";
import { useMemberActivity } from "@/lib/api/organizations/user-activity";
import { useCurrentUserRole } from "@/lib/hooks/use-current-user-role";
import { Role, type UserRoleState } from "@/types/user";
import { None, Some, type Option } from "@/types/option";
import type { ActivitySummary } from "@/lib/member-activity-copy";
import { createMockUser } from "../../../test-utils";

vi.mock("@/lib/api/organizations/user-activity", () => ({ useMemberActivity: vi.fn() }));
vi.mock("@/lib/hooks/use-current-user-role", () => ({ useCurrentUserRole: vi.fn() }));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganization: { name: "Acme" }, currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/hooks/use-now", () => ({ useNow: () => DateTime.fromISO("2026-12-19T15:00:00Z") }));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: object) => unknown) => select({ setIsACoach: vi.fn(), isACoach: false }),
}));
vi.mock("@/components/ui/members/add-member-button", () => ({ AddMemberButton: () => null }));
const listProps = vi.hoisted(() => ({ activityOf: undefined as unknown }));
vi.mock("@/components/ui/members/member-list", () => ({
  MemberList: (props: { activityOf: unknown }) => {
    listProps.activityOf = props.activityOf;
    return null;
  },
}));

const admin: UserRoleState = { status: "success", role: Role.Admin, hasAccess: true };
const pending = createMockUser({ id: "p1", invite_status: "pending" });
const active = createMockUser({ id: "a1", invite_status: "active" });

function renderAs(role: UserRoleState) {
  vi.mocked(useCurrentUserRole).mockReturnValue(role);
  render(
    <MemberContainer
      users={[pending, active]}
      relationships={[]}
      userSession={{ id: "a1", roles: [] } as never}
      onRefresh={vi.fn()}
      isLoading={false}
      openAddMemberDialog={None}
      onAddMemberDialogClose={vi.fn()}
    />
  );
  return listProps.activityOf as Option<(user: typeof pending) => ActivitySummary>;
}

describe("MemberContainer activity", () => {
  beforeEach(() => {
    vi.mocked(useMemberActivity).mockReturnValue({
      kind: "loaded",
      byUser: new Map([
        ["a1", { user_id: "a1", last_active_at: Some(DateTime.fromISO("2026-12-19T14:58:00Z")), last_login_at: None }],
      ]),
    });
  });

  it("shows activity once read, with pending invites never logged in", () => {
    const activityOf = renderAs(admin);
    expect(useMemberActivity).toHaveBeenLastCalledWith("org-1");
    expect(activityOf.some && activityOf.val(pending)).toEqual({ kind: "neverLoggedIn" });
    expect(activityOf.some && activityOf.val(active)).toEqual({ kind: "activeNow", lastLogin: None });
  });

  it.each([{ kind: "loading" as const }, { kind: "failed" as const, retry: vi.fn() }])(
    "shows nothing while $kind",
    (state) => {
      vi.mocked(useMemberActivity).mockReturnValue(state);
      expect(renderAs(admin).none).toBe(true);
    }
  );
});
