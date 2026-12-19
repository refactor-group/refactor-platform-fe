import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MemberIntentKind } from "@/components/ui/members/list/member-intent";
import { RowMenu } from "@/components/ui/members/list/row-menu";
import type { MemberActions } from "@/components/ui/members/list/use-member-actions";
import { memberEntries } from "@/lib/members-list/people";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { Role, type User, type UserRoleState } from "@/types/user";
import { createMockUser, createMockUserRole } from "../../../../test-utils";
import { ORG, coaching, person } from "../../../../lib/members-list/fixtures";

const PROMOTE = "Grant organization admin access";
const DEMOTE = "Revoke organization admin access";
const CHANGE = "Change relationship type";

const admin: UserRoleState = { status: "success", role: Role.Admin, hasAccess: true };
const member: UserRoleState = { status: "success", role: Role.User, hasAccess: true };

const ADA = person("ada", "Ada", "Lovelace");
const BOB = person("bob", "Bob", "Jones");

function fakeActions(pending = false): MemberActions {
  return {
    changeRole: vi.fn(async () => {}),
    rolePending: vi.fn(() => pending),
    resendInvite: vi.fn(async () => {}),
    removeFromOrganization: vi.fn(async () => true),
    deleteAccount: vi.fn(async () => true),
  };
}

interface Options {
  subject?: User;
  relationships?: CoachingRelationshipWithUserNames[];
  viewer?: UserRoleState;
  selfId?: string;
  actions?: MemberActions;
}

function renderMenu({ subject = ADA, relationships = [], viewer = admin, selfId = "me", actions = fakeActions() }: Options = {}) {
  const entry = memberEntries([subject, BOB], relationships, ORG, selfId).get(subject.id)!;
  const onIntent = vi.fn();
  render(<RowMenu entry={entry} viewerRole={viewer} actions={actions} onIntent={onIntent} />);
  return { entry, onIntent, actions };
}

async function openMenu() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Actions for Ada Lovelace" }));
  await screen.findByRole("menu");
  return user;
}

const item = (name: string) => screen.queryByRole("menuitem", { name });

describe("RowMenu", () => {
  it("offers only Grant on a Member's row", async () => {
    renderMenu();
    await openMenu();
    expect(item(PROMOTE)).toBeInTheDocument();
    expect(item(DEMOTE)).toBeNull();
  });

  it("offers only Revoke on an Admin's row", async () => {
    renderMenu({ subject: person("ada", "Ada", "Lovelace", { admin: true }) });
    await openMenu();
    expect(item(DEMOTE)).toBeInTheDocument();
    expect(item(PROMOTE)).toBeNull();
  });

  it("offers no role change, Remove or Delete on the viewer's own row", async () => {
    renderMenu({ selfId: "ada" });
    await openMenu();
    expect(item("Pair with other member")).toBeInTheDocument();
    expect(item(PROMOTE)).toBeNull();
    expect(item(DEMOTE)).toBeNull();
    expect(item("Remove from organization")).toBeNull();
    expect(item("Delete account…")).toBeNull();
  });

  it("is hidden from a plain member", () => {
    renderMenu({ viewer: member });
    expect(screen.queryByRole("button", { name: "Actions for Ada Lovelace" })).toBeNull();
  });

  it("offers no role change for a global SuperAdmin with no membership here", async () => {
    const superAdmin = createMockUser({
      id: "ada",
      first_name: "Ada",
      last_name: "Lovelace",
      roles: [createMockUserRole({ role: Role.SuperAdmin, organization_id: null })],
    });
    renderMenu({ subject: superAdmin });
    await openMenu();
    expect(item(PROMOTE)).toBeNull();
    expect(item(DEMOTE)).toBeNull();
  });

  it("disables the role change while one is in flight", async () => {
    renderMenu({ actions: fakeActions(true) });
    await openMenu();
    expect(item(PROMOTE)).toHaveAttribute("aria-disabled", "true");
  });

  it("changes the role through the shared actions", async () => {
    const { entry, actions } = renderMenu();
    const user = await openMenu();
    await user.click(item(PROMOTE)!);
    expect(actions.changeRole).toHaveBeenCalledWith(entry, Role.Admin);
  });

  it("hides Change relationship without a relationship", async () => {
    renderMenu();
    await openMenu();
    expect(item(CHANGE)).toBeNull();
  });

  it("enables Change relationship when one can change", async () => {
    renderMenu({ relationships: [coaching(BOB, ADA)] });
    await openMenu();
    expect(item(CHANGE)).not.toHaveAttribute("aria-disabled");
  });

  it("disables Change relationship when none can change", async () => {
    renderMenu({ relationships: [coaching(BOB, ADA), coaching(ADA, BOB)] });
    await openMenu();
    expect(item(CHANGE)).toHaveAttribute("aria-disabled", "true");
  });

  it("offers Remove and Delete account… for others, each as an intent", async () => {
    const { onIntent } = renderMenu();
    const user = await openMenu();
    expect(item("Delete account…")).toHaveClass("text-destructive");
    await user.click(item("Remove from organization")!);
    expect(onIntent).toHaveBeenLastCalledWith({ kind: MemberIntentKind.Remove, personId: "ada" });
    await openMenu();
    await user.click(item("Delete account…")!);
    expect(onIntent).toHaveBeenLastCalledWith({ kind: MemberIntentKind.Delete, personId: "ada" });
  });

  it("asks for the pairing dialog", async () => {
    const { onIntent } = renderMenu();
    const user = await openMenu();
    await user.click(item("Pair with other member")!);
    expect(onIntent).toHaveBeenCalledWith({ kind: MemberIntentKind.Pair, personId: "ada" });
  });

  it("leads with Resend invitation on an expired invitation", async () => {
    const { actions, entry } = renderMenu({ subject: person("ada", "Ada", "Lovelace", { invite: "expired" }) });
    const user = await openMenu();
    const items = screen.getAllByRole("menuitem");
    expect(items[0]).toHaveTextContent("Resend invitation");
    await user.click(items[0]);
    expect(actions.resendInvite).toHaveBeenCalledWith(entry);
  });

  it.each(["pending", "active"] as const)("offers no Resend invitation when the invitation is %s", async (invite) => {
    renderMenu({ subject: person("ada", "Ada", "Lovelace", { invite }) });
    await openMenu();
    expect(item("Resend invitation")).toBeNull();
  });
});
