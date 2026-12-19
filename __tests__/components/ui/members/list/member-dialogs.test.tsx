import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MemberDialogs } from "@/components/ui/members/list/member-dialogs";
import { type MemberIntent, MemberIntentKind } from "@/components/ui/members/list/member-intent";
import type { MemberActions } from "@/components/ui/members/list/use-member-actions";
import { memberEntries } from "@/lib/members-list/people";
import { None, type Option, Some } from "@/types/option";
import { ORG, coaching, person } from "../../../../lib/members-list/fixtures";

vi.mock("@/lib/api/coaching-relationships", () => ({
  useCoachingRelationshipMutation: () => ({ createNested: vi.fn() }),
  CoachingRelationshipApi: { list: vi.fn(async () => []), changeKind: vi.fn() },
}));

vi.mock("@/lib/toast", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

const ADA = person("ada", "Ada", "Lovelace");
const BOB = person("bob", "Bob", "Jones");
const USERS = [ADA, BOB];
const ENTRIES = memberEntries(USERS, [coaching(BOB, ADA)], ORG, "me");

function deferred() {
  let resolve: (value: boolean) => void = () => {};
  const promise = new Promise<boolean>((r) => (resolve = r));
  return { promise, resolve };
}

function fakeActions(): MemberActions {
  return {
    changeRole: vi.fn(async () => {}),
    rolePending: vi.fn(() => false),
    resendInvite: vi.fn(async () => {}),
    removeFromOrganization: vi.fn(async () => true),
    deleteAccount: vi.fn(async () => true),
  };
}

function renderHost(intent: Option<MemberIntent>, actions = fakeActions()) {
  const onClose = vi.fn();
  render(
    <MemberDialogs
      intent={intent}
      onClose={onClose}
      entries={ENTRIES}
      users={USERS}
      organizationId={ORG}
      organizationName={Some("Acme Corp")}
      actions={actions}
      onRefresh={vi.fn()}
    />
  );
  return { onClose, actions };
}

const forAda = (kind: MemberIntentKind) => Some({ kind, personId: "ada" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("MemberDialogs", () => {
  it("renders nothing without an intent", () => {
    renderHost(None);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("renders nothing for a person it doesn't know", () => {
    renderHost(Some({ kind: MemberIntentKind.Remove, personId: "ghost" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("opens Pair for that person", () => {
    renderHost(forAda(MemberIntentKind.Pair));
    expect(screen.getByText("Pair Ada Lovelace")).toBeInTheDocument();
  });

  it("opens Change relationship for that person", () => {
    renderHost(forAda(MemberIntentKind.ChangeRelationship));
    expect(screen.getByText("Change Ada Lovelace's relationship")).toBeInTheDocument();
  });

  it("opens Remove for that person, naming the organization", () => {
    renderHost(forAda(MemberIntentKind.Remove));
    expect(
      screen.getByRole("heading", { name: "Remove Ada Lovelace from Acme Corp" })
    ).toBeInTheDocument();
  });

  it("opens Delete for that person", () => {
    renderHost(forAda(MemberIntentKind.Delete));
    expect(
      screen.getByRole("heading", { name: "Delete Ada Lovelace's account" })
    ).toBeInTheDocument();
  });

  it("Remove stays open while pending and closes once removed", async () => {
    const user = userEvent.setup();
    const removal = deferred();
    const actions = fakeActions();
    vi.mocked(actions.removeFromOrganization).mockReturnValue(removal.promise);
    const { onClose } = renderHost(forAda(MemberIntentKind.Remove), actions);

    await user.click(screen.getByRole("button", { name: "Remove" }));

    expect(actions.removeFromOrganization).toHaveBeenCalledWith(ENTRIES.get("ada"));
    expect(screen.getByRole("button", { name: "Removing..." })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => removal.resolve(true));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("Remove stays open when the removal fails", async () => {
    const user = userEvent.setup();
    const actions = fakeActions();
    vi.mocked(actions.removeFromOrganization).mockResolvedValue(false);
    const { onClose } = renderHost(forAda(MemberIntentKind.Remove), actions);

    await user.click(screen.getByRole("button", { name: "Remove" }));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Remove" })).toBeEnabled();
  });

  it.each([true, false])("Delete closes when the action resolves %s", async (result) => {
    const user = userEvent.setup();
    const actions = fakeActions();
    vi.mocked(actions.deleteAccount).mockResolvedValue(result);
    const { onClose } = renderHost(forAda(MemberIntentKind.Delete), actions);

    await user.click(screen.getByRole("button", { name: "Delete account" }));

    expect(actions.deleteAccount).toHaveBeenCalledWith(ENTRIES.get("ada"));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
