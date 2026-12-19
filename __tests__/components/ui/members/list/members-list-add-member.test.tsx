import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DateTime } from "ts-luxon";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MembersList } from "@/components/ui/members/list/members-list";
import { useMemberActivity } from "@/lib/api/organizations/user-activity";
import { useCurrentUserRole } from "@/lib/hooks/use-current-user-role";
import { UiPreferencesStoreProvider } from "@/lib/providers/ui-preferences-state-store-provider";
import { AddMemberMode } from "@/lib/add-member-dialog-model";
import { None, Some, type Option } from "@/types/option";
import { Role } from "@/types/user";
import type { UserSession } from "@/types/user-session";
import { drawing } from "../../../../lib/members-list/fixtures";

vi.mock("@/lib/api/organizations/user-activity", () => ({ useMemberActivity: vi.fn() }));
vi.mock("@/lib/hooks/use-current-user-role", () => ({ useCurrentUserRole: vi.fn() }));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganization: { name: "Acme" }, currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/hooks/use-now", () => ({ useNow: () => DateTime.fromISO("2026-12-19T15:00:00Z") }));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: object) => unknown) => select({ setIsACoach: vi.fn(), isACoach: false }),
}));
// Typed input lives in the dialog, so it survives only if the dialog does.
vi.mock("@/components/ui/members/add-member-dialog", () => ({
  AddMemberDialog: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="Add member">
      <input aria-label="Email" />
      <button onClick={onClose}>Close</button>
    </div>
  ),
}));
vi.mock("@/lib/api/organizations/users", () => ({
  UserApi: { resendInvite: vi.fn() },
  useUserMutation: () => ({ deleteNested: vi.fn(), removeFromOrganization: vi.fn(), updateRole: vi.fn() }),
}));
vi.mock("@/lib/api/coaching-relationships", () => ({
  useCoachingRelationshipMutation: () => ({ createNested: vi.fn() }),
  CoachingRelationshipApi: { list: vi.fn(async () => []), changeKind: vi.fn() },
}));
vi.mock("@/lib/toast", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

const SESSION = { id: "jim", roles: [] } as unknown as UserSession;

/** A window whose width changes fire the media queries' change listeners. */
function stubResizableWidth(initial: number) {
  let width = initial;
  const listeners = new Set<() => void>();
  window.matchMedia = vi.fn((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    const max = /max-width:\s*(\d+)px/.exec(query);
    const fits = (!min || width >= Number(min[1])) && (!max || width <= Number(max[1]));
    return {
      matches: query.includes("prefers-reduced-motion") || fits,
      media: query,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    };
  }) as unknown as typeof window.matchMedia;
  return (next: number) =>
    act(() => {
      width = next;
      listeners.forEach((listener) => listener());
    });
}

function renderList(request: Option<AddMemberMode>) {
  const { users, relationships } = drawing();
  render(
    <UiPreferencesStoreProvider>
      <MembersList
        users={users}
        relationships={relationships}
        userSession={SESSION}
        onRefresh={vi.fn()}
        isLoading={false}
        loadFailed={false}
        openAddMemberDialog={request}
        onAddMemberDialogClose={vi.fn()}
      />
    </UiPreferencesStoreProvider>
  );
}

describe("MembersList Add member across the phone/wide switch", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(useMemberActivity).mockReturnValue({ kind: "loading" });
    vi.mocked(useCurrentUserRole).mockReturnValue({ status: "success", role: Role.Admin, hasAccess: true });
  });

  it("keeps the open dialog and its typed input when the layout switches", async () => {
    const resize = stubResizableWidth(1440);
    renderList(None);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Add member" }));
    await user.type(screen.getByRole("textbox", { name: "Email" }), "pat@example.com");

    resize(390);
    expect(screen.getByText("Add")).toBeInTheDocument(); // the phone label
    expect(screen.getByRole("textbox", { name: "Email" })).toHaveValue("pat@example.com");

    resize(1440);
    expect(screen.getByRole("dialog", { name: "Add member" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Email" })).toHaveValue("pat@example.com");
  });

  it("does not reopen a closed ?addMember dialog after the layout switches", async () => {
    const resize = stubResizableWidth(1440);
    renderList(Some(AddMemberMode.Create));
    await userEvent.setup().click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    resize(390);
    resize(1440);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
