import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { DateTime } from "ts-luxon";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MembersList } from "@/components/ui/members/list/members-list";
import { useMemberActivity } from "@/lib/api/organizations/user-activity";
import { useCurrentUserRole } from "@/lib/hooks/use-current-user-role";
import {
  UiPreferencesStoreContext,
  UiPreferencesStoreProvider,
} from "@/lib/providers/ui-preferences-state-store-provider";
import { createUiPreferencesStore } from "@/lib/stores/ui-preferences-state-store";
import { toast } from "@/lib/toast";
import { coachesAnyone, type CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import { None, Some } from "@/types/option";
import { Role, type User, type UserRoleState } from "@/types/user";
import type { UserSession } from "@/types/user-session";
import { drawing, person } from "../../../../lib/members-list/fixtures";

vi.mock("@/lib/api/organizations/user-activity", () => ({ useMemberActivity: vi.fn() }));
vi.mock("@/lib/hooks/use-current-user-role", () => ({ useCurrentUserRole: vi.fn() }));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganization: { name: "Acme" }, currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/hooks/use-now", () => ({ useNow: () => DateTime.fromISO("2026-12-19T15:00:00Z") }));
const auth = vi.hoisted(() => ({ setIsACoach: vi.fn(), isACoach: false }));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: object) => unknown) => select(auth),
}));
vi.mock("@/components/ui/members/add-member-button", () => ({
  AddMemberButton: () => <button type="button">Add Member</button>,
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

const admin: UserRoleState = { status: "success", role: Role.Admin, hasAccess: true };
const member: UserRoleState = { status: "success", role: Role.User, hasAccess: true };
const SESSION = { id: "jim", roles: [] } as unknown as UserSession;
const NAMES_IN_ORDER = [
  "Jim Hodapp",
  "Caleb Ortiz",
  "Ehab Bandar",
  "Mark Richardson",
  "Nina Park",
  "Omar Haddad",
  "Priya Raman",
  "Sarah Kim",
  "Tess Moreau",
];

interface Options {
  users?: User[];
  relationships?: CoachingRelationshipWithUserNames[];
  isLoading?: boolean;
  loadFailed?: boolean;
  wrapper?: (children: ReactNode) => ReactNode;
}

function renderList({
  users = drawing().users,
  relationships = drawing().relationships,
  isLoading = false,
  loadFailed = false,
  wrapper = (children) => <UiPreferencesStoreProvider>{children}</UiPreferencesStoreProvider>,
}: Options = {}) {
  const onRefresh = vi.fn();
  const view = render(
    wrapper(
      <MembersList
        users={users}
        relationships={relationships}
        userSession={SESSION}
        onRefresh={onRefresh}
        isLoading={isLoading}
        loadFailed={loadFailed}
        openAddMemberDialog={None}
        onAddMemberDialogClose={vi.fn()}
      />
    )
  );
  return { onRefresh, ...view };
}

const user = () => userEvent.setup();

async function showAllPeople() {
  await user().click(screen.getByRole("radio", { name: "All people" }));
  return screen.getByRole("table", { name: "Members" });
}

/** Each body row's person name, in order. */
function rowNames(): string[] {
  const body = within(screen.getByRole("table", { name: "Members" })).getAllByRole("rowgroup")[1];
  return within(body)
    .getAllByRole("row")
    .map((row) => within(row).getAllByRole("cell")[0].querySelector("span.truncate")!.textContent!);
}

// The search field's own × is also "Clear search".
const noMatchButton = (label: string) => screen.getByText(label, { selector: "button" });

const countLine = () => screen.getByText(/^Acme ·/);

async function search(text: string) {
  const u = user();
  await u.click(screen.getByRole("button", { name: "Search members" }));
  await u.type(await screen.findByRole("searchbox", { name: "Find a person" }), text);
}

async function chooseRole(name: "Admins" | "Members") {
  const u = user();
  await u.click(screen.getByRole("button", { name: "Role" }));
  await u.click(await screen.findByRole("menuitemradio", { name: new RegExp(name) }));
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  auth.isACoach = false;
  vi.mocked(useCurrentUserRole).mockReturnValue(admin);
  vi.mocked(useMemberActivity).mockReturnValue({
    kind: "loaded",
    byUser: new Map([
      ["jim", { user_id: "jim", last_active_at: Some(DateTime.fromISO("2026-12-19T14:58:00Z")), last_login_at: None }],
      [
        "mark",
        {
          user_id: "mark",
          last_active_at: Some(DateTime.fromISO("2026-12-19T12:00:00Z")),
          last_login_at: Some(DateTime.fromISO("2026-12-18T15:00:00Z")),
        },
      ],
    ]),
  });
});

describe("MembersList states", () => {
  it("shows skeleton rows while loading", () => {
    renderList({ isLoading: true });
    expect(screen.getByRole("status", { name: "Loading members" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Members" })).toBeInTheDocument();
  });

  it("shows the skeleton until the stored view has loaded", () => {
    const store = createUiPreferencesStore();
    vi.spyOn(store.persist, "hasHydrated").mockReturnValue(false);
    renderList({
      wrapper: (children) => (
        <UiPreferencesStoreContext.Provider value={store}>{children}</UiPreferencesStoreContext.Provider>
      ),
    });
    expect(screen.getByRole("status", { name: "Loading members" })).toBeInTheDocument();
  });

  it("shows the list failure with Try again", async () => {
    const { onRefresh } = renderList({ loadFailed: true });
    expect(screen.getByRole("alert")).toHaveTextContent("Members did not load.");
    await user().click(screen.getByRole("button", { name: "Try again" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});

describe("MembersList, All people", () => {
  it("lists self first, then by name, with You", async () => {
    renderList();
    await showAllPeople();
    expect(rowNames()).toEqual(NAMES_IN_ORDER);
    const [selfRow] = within(screen.getAllByRole("rowgroup")[1]).getAllByRole("row");
    expect(within(selfRow).getByText("You")).toBeInTheDocument();
  });

  it("labels the columns", async () => {
    renderList();
    await showAllPeople();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Person",
      "Role",
      "Last active",
      "Last login",
      "Coached by",
      "",
    ]);
  });

  it("counts people and invitations", async () => {
    renderList();
    expect(countLine()).toHaveTextContent("Acme · 9 people · 2 invited");
    expect(countLine()).toHaveAttribute("aria-live", "polite");
  });

  it("narrows rows and the count by search", async () => {
    renderList();
    await showAllPeople();
    await search("ehab");
    expect(rowNames()).toEqual(["Ehab Bandar"]);
    expect(countLine()).toHaveTextContent("Acme · 1 of 9 people · 2 invited");
  });

  it("narrows by role, shows the chip, and the chip clears it", async () => {
    renderList();
    await showAllPeople();
    await chooseRole("Admins");
    expect(rowNames()).toEqual(["Jim Hodapp", "Mark Richardson"]);
    expect(countLine()).toHaveTextContent("Acme · 2 of 9 people · 2 invited");
    await user().click(screen.getByRole("button", { name: "Clear Admins" }));
    expect(rowNames()).toEqual(NAMES_IN_ORDER);
    expect(screen.queryByRole("button", { name: "Clear Admins" })).toBeNull();
  });

  it("combines search and role", async () => {
    renderList();
    await showAllPeople();
    await chooseRole("Admins");
    await search("ar");
    expect(rowNames()).toEqual(["Mark Richardson"]);
  });

  it("says no one matches a search, and clears it", async () => {
    renderList();
    await showAllPeople();
    await search("zed");
    expect(screen.getByText("No one matches “zed”.")).toBeInTheDocument();
    expect(screen.getByText("Check the spelling, or search by email.")).toBeInTheDocument();
    await user().click(noMatchButton("Clear search"));
    expect(rowNames()).toEqual(NAMES_IN_ORDER);
  });

  it("says no one matches a filter, and clears it", async () => {
    const { jim, mark } = drawing();
    renderList({ users: [jim, mark], relationships: [] });
    await showAllPeople();
    await chooseRole("Members");
    expect(screen.getByText("No members match.")).toBeInTheDocument();
    expect(screen.getByText("Try another role.")).toBeInTheDocument();
    await user().click(noMatchButton("Clear filter"));
    expect(rowNames()).toEqual(["Jim Hodapp", "Mark Richardson"]);
  });

  it("says no one matches both, and clears both", async () => {
    renderList();
    await showAllPeople();
    await chooseRole("Members");
    await search("mark");
    expect(screen.getByText("No members match “mark”.")).toBeInTheDocument();
    await user().click(noMatchButton("Clear search and filter"));
    expect(rowNames()).toEqual(NAMES_IN_ORDER);
    expect(screen.queryByRole("button", { name: "Clear Members" })).toBeNull();
  });

  it("shows activity once loaded", async () => {
    renderList();
    await showAllPeople();
    const [jimRow, , , markRow] = within(screen.getAllByRole("rowgroup")[1]).getAllByRole("row");
    expect(within(jimRow).getByText("Active now")).toBeInTheDocument();
    const markCells = within(markRow).getAllByRole("cell");
    expect(markCells[2]).toHaveTextContent("3 hours ago");
    expect(markCells[3]).toHaveTextContent("1 day ago");
    expect(rowCells("Tess Moreau")[2]).toHaveTextContent("Never logged in");
  });

  it("shows skeleton bars while activity loads", async () => {
    vi.mocked(useMemberActivity).mockReturnValue({ kind: "loading" });
    renderList();
    await showAllPeople();
    expect(rowCells("Jim Hodapp")[2].querySelector(".animate-pulse")).not.toBeNull();
  });

  it("shows dashes and one toast with a stable id when activity fails", async () => {
    const retry = vi.fn();
    vi.mocked(useMemberActivity).mockReturnValue({ kind: "failed", retry });
    renderList();
    await showAllPeople();
    expect(within(rowCells("Jim Hodapp")[2]).getByLabelText("Not available")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith("Member activity did not load.", {
      id: "member-activity-failed",
      action: { label: "Try again", onClick: retry },
    });
  });

  it("shows the coaches by full name", async () => {
    renderList();
    await showAllPeople();
    expect(rowCells("Sarah Kim")[4]).toHaveTextContent("Jim Hodapp, Mark Richardson +2");
    expect(rowCells("Mark Richardson")[4]).toHaveTextContent("No coach");
  });

  it("offers Resend on an expired invitation to admins", async () => {
    renderList();
    await showAllPeople();
    expect(within(rowCells("Tess Moreau")[0]).getByRole("button", { name: "Resend" })).toBeInTheDocument();
    expect(within(rowCells("Tess Moreau")[0]).getByText("Invitation expired")).toBeInTheDocument();
    expect(within(rowCells("Priya Raman")[0]).getByText("Invited")).toBeInTheDocument();
  });
});

describe("MembersList, By relationship", () => {
  const tree = () => screen.getByRole("list", { name: "Members by relationship" });
  const groups = () => within(tree()).getAllByRole("listitem").filter((li) => li.parentElement === tree());
  const nameOf = (item: HTMLElement) => item.querySelector("span.truncate")!.textContent;
  const isDimmed = (item: HTMLElement) => item.firstElementChild!.classList.contains("opacity-[0.45]");
  const childNames = (label: string) =>
    within(screen.getByRole("list", { name: label }))
      .getAllByRole("listitem")
      .filter((li) => li.parentElement?.getAttribute("aria-label") === label)
      .map(nameOf);

  it("is the default view", () => {
    renderList();
    expect(groups().map(nameOf)).toEqual(["Jim Hodapp", "Mark Richardson", "Nina Park", "Omar Haddad"]);
  });

  it("dims a parent that doesn't match and keeps the match under every parent", async () => {
    renderList();
    await search("sarah");
    expect(groups().map(nameOf)).toEqual(["Jim Hodapp", "Mark Richardson", "Nina Park", "Omar Haddad"]);
    expect(groups().every(isDimmed)).toBe(true);
    for (const first of ["Jim", "Mark", "Nina", "Omar"]) {
      expect(childNames(`People ${first} works with`)).toEqual(["Sarah Kim"]);
    }
    expect(screen.queryByRole("list", { name: "No relationships yet" })).toBeNull();
  });

  it("holds every group open without chevrons while filtering, and restores a collapsed group after", async () => {
    renderList();
    const u = user();
    const marks = screen.getByRole("list", { name: "People Mark works with" });
    await u.click(screen.getByRole("button", { name: "Collapse Mark Richardson's people" }));
    expect(marks).not.toBeVisible();

    await search("sarah");
    expect(screen.getByRole("list", { name: "People Mark works with" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^(Collapse|Expand) / })).toBeNull();

    await u.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByRole("button", { name: "Expand Mark Richardson's people" })).toBeInTheDocument();
    expect(marks).not.toBeVisible();
    expect(screen.getByRole("button", { name: "Collapse Jim Hodapp's people" })).toBeInTheDocument();
  });

  it("narrows the tree by role", async () => {
    renderList();
    await chooseRole("Admins");
    expect(groups().map(nameOf)).toEqual(["Jim Hodapp", "Mark Richardson"]);
    expect(groups().some(isDimmed)).toBe(false);
    expect(childNames("People Jim works with")).toEqual(["Mark Richardson"]);
    expect(childNames("People Mark works with")).toEqual(["Jim Hodapp"]);
    expect(screen.queryByRole("list", { name: "No relationships yet" })).toBeNull();
  });

  it("says no one matches", async () => {
    renderList();
    await search("zed");
    expect(screen.getByText("No one matches “zed”.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Members by relationship" })).toBeNull();
  });
});

describe("MembersList view", () => {
  it("opens on By relationship", () => {
    renderList();
    expect(screen.getByRole("radio", { name: "By relationship" })).toBeChecked();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("remembers the view per user", async () => {
    const { unmount } = renderList();
    await showAllPeople();
    unmount();
    renderList();
    expect(screen.getByRole("radio", { name: "All people" })).toBeChecked();
    expect(screen.getByRole("table", { name: "Members" })).toBeInTheDocument();
  });
});

describe("MembersList menu and access", () => {
  it("opens the Remove and Delete dialogs from a row's menu", async () => {
    renderList();
    await showAllPeople();
    const u = user();
    await u.click(screen.getByRole("button", { name: "Actions for Ehab Bandar" }));
    await u.click(await screen.findByRole("menuitem", { name: "Remove from organization" }));
    expect(await screen.findByRole("alertdialog", { name: "Remove Ehab Bandar from Acme" })).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Cancel" }));

    await u.click(screen.getByRole("button", { name: "Actions for Ehab Bandar" }));
    await u.click(await screen.findByRole("menuitem", { name: "Delete account…" }));
    expect(await screen.findByRole("alertdialog", { name: "Delete Ehab Bandar's account" })).toBeInTheDocument();
  });

  it("shows Add member to admins", () => {
    renderList();
    expect(screen.getByRole("button", { name: "Add Member" })).toBeInTheDocument();
  });

  it("shows Add member to a coach who isn't an admin", () => {
    auth.isACoach = true;
    vi.mocked(useCurrentUserRole).mockReturnValue(member);
    renderList();
    expect(screen.getByRole("button", { name: "Add Member" })).toBeInTheDocument();
  });

  it("hides Add member from a member who coaches no one", () => {
    vi.mocked(useCurrentUserRole).mockReturnValue(member);
    renderList();
    expect(screen.queryByRole("button", { name: "Add Member" })).toBeNull();
  });

  it("records whether the viewer coaches anyone", () => {
    const { relationships } = drawing();
    renderList({ relationships });
    expect(auth.setIsACoach).toHaveBeenCalledWith(coachesAnyone(relationships));
  });

  it("counts a single person in the singular", () => {
    renderList({ users: [person("jim", "Jim", "Hodapp", { admin: true })], relationships: [] });
    expect(countLine()).toHaveTextContent("Acme · 1 person");
  });
});

function rowCells(name: string): HTMLElement[] {
  const body = within(screen.getByRole("table", { name: "Members" })).getAllByRole("rowgroup")[1];
  const row = within(body)
    .getAllByRole("row")
    .find((r) => within(r).getAllByRole("cell")[0].querySelector("span.truncate")!.textContent === name)!;
  return within(row).getAllByRole("cell");
}
