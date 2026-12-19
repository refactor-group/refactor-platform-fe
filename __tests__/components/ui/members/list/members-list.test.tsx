import { fireEvent, render, screen, within } from "@testing-library/react";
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
const org = vi.hoisted(() => ({ name: "Acme" }));
vi.mock("@/lib/hooks/use-current-organization", () => ({
  useCurrentOrganization: () => ({ currentOrganization: { name: org.name }, currentOrganizationId: "org-1" }),
}));
vi.mock("@/lib/hooks/use-now", () => ({ useNow: () => DateTime.fromISO("2026-12-19T15:00:00Z") }));
const auth = vi.hoisted(() => ({ setIsACoach: vi.fn(), isACoach: false }));
vi.mock("@/lib/providers/auth-store-provider", () => ({
  useAuthStore: (select: (s: object) => unknown) => select(auth),
}));
vi.mock("@/components/ui/members/add-member-button", () => ({
  AddMemberButton: ({ label }: { label: string }) => <button type="button">{label}</button>,
  AddMemberDialogHost: () => null,
  useAddMemberDialog: () => ({ mode: { some: false, none: true }, openFromButton: vi.fn(), close: vi.fn() }),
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

/** Answers width queries as if the window were this wide, under reduced motion so collapses finish at once. */
function stubWidth(width: number) {
  window.matchMedia = vi.fn((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    const max = /max-width:\s*(\d+)px/.exec(query);
    const fits = (!min || width >= Number(min[1])) && (!max || width <= Number(max[1]));
    return {
      matches: query.includes("prefers-reduced-motion") || fits,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
  }) as unknown as typeof window.matchMedia;
}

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
const liveRegion = () => document.querySelector('[aria-live="polite"]')!;
const foldedLine = (scope: HTMLElement) => scope.querySelector("[data-folded-line]")!;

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
  stubWidth(1440);
  org.name = "Acme";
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

  it.each([
    ["loading", { isLoading: true }],
    ["failed", { loadFailed: true }],
  ])("keeps the count line empty while the list is %s", (_, options) => {
    renderList(options);
    expect(liveRegion()).toBeEmptyDOMElement();
  });

  it("keeps the count line empty while the organization has no name", () => {
    org.name = "";
    renderList();
    expect(liveRegion()).toBeEmptyDOMElement();
  });

  it("keeps the count line when nothing matches", async () => {
    renderList();
    await search("zed");
    expect(liveRegion()).toHaveTextContent("Acme · 0 of 9 people · 2 invited");
  });
});

describe("MembersList, All people", () => {
  it("lists self first, then by name, with You", async () => {
    renderList();
    await showAllPeople();
    expect(rowNames()).toEqual(NAMES_IN_ORDER);
    const [selfRow] = within(screen.getAllByRole("rowgroup")[1]).getAllByRole("row");
    // Beside the name from sm; below sm it leads the folded line.
    const [nameYou, foldedYou] = within(selfRow).getAllByText("You");
    expect(nameYou).toHaveClass("max-sm:hidden");
    expect(foldedYou).toHaveClass("sm:hidden");
    expect(foldedLine(selfRow)).toContainElement(foldedYou);
  });

  it("labels the columns", async () => {
    renderList();
    await showAllPeople();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Person",
      "Org role",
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
    expect(within(within(jimRow).getAllByRole("cell")[2]).getByText("Active now")).toBeInTheDocument();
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

  it("offers Resend only in an expired invitation's row menu", async () => {
    renderList();
    await showAllPeople();
    expect(screen.queryByRole("button", { name: "Resend" })).toBeNull();
    expect(within(rowCells("Tess Moreau")[0]).getAllByText("Invitation expired")[0]).toBeInTheDocument();
    expect(within(rowCells("Priya Raman")[0]).getAllByText("Invited")[0]).toBeInTheDocument();
    const u = user();
    await u.click(screen.getByRole("button", { name: "Actions for Tess Moreau" }));
    expect((await screen.findAllByRole("menuitem"))[0]).toHaveTextContent("Resend invitation");
  });

  it("offers no row menu, so no Resend, to a member", async () => {
    vi.mocked(useCurrentUserRole).mockReturnValue(member);
    renderList();
    await showAllPeople();
    expect(screen.queryByRole("button", { name: "Actions for Tess Moreau" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Resend" })).toBeNull();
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

/** Self ("Jim Hodapp") plus others: 50 each under A to D, then the rest under E. */
function organizationOf(size: number): User[] {
  const others = Array.from({ length: size - 1 }, (_, n) => {
    const letter = "ABCDE"[Math.min(Math.floor(n / 50), 4)];
    const id = `${letter}${String(n % 50).padStart(3, "0")}`;
    return person(id, id, "Person");
  });
  return [person("jim", "Jim", "Hodapp", { admin: true }), ...others];
}

describe("MembersList, paged by name", () => {
  const pages = () => screen.queryByRole("navigation", { name: "Pages" });
  const range = (text: string) => within(pages()!).getByText(text);
  const renderLarge = () => renderList({ users: organizationOf(240), relationships: [] });

  async function toPageB() {
    await user().click(screen.getByRole("button", { name: "Page B" }));
    range("52–101 of 240 people");
  }

  it("pages All people only, with self pinned above page one", async () => {
    renderLarge();
    expect(pages()).toBeNull();
    await showAllPeople();
    range("1–51 of 240 people");
    expect(rowNames()).toHaveLength(51);
    expect(rowNames().slice(0, 2)).toEqual(["Jim Hodapp", "A000 Person"]);
  });

  it("shows the next name range", async () => {
    renderLarge();
    await showAllPeople();
    await toPageB();
    expect(rowNames()).toHaveLength(50);
    expect(rowNames()[0]).toBe("B000 Person");
  });

  it("hides the pager when a search leaves 50 or fewer", async () => {
    renderLarge();
    await showAllPeople();
    await search("B0");
    expect(rowNames()).toHaveLength(50);
    expect(pages()).toBeNull();
  });

  it("starts over on page one when the search changes", async () => {
    renderLarge();
    await showAllPeople();
    await toPageB();
    await search("Person");
    range("1–50 of 239 people");
  });

  it("starts over on page one when the role changes", async () => {
    renderLarge();
    await showAllPeople();
    await toPageB();
    await chooseRole("Members");
    range("1–50 of 239 people");
  });

  it("starts over on page one when the view changes", async () => {
    renderLarge();
    await showAllPeople();
    await toPageB();
    await user().click(screen.getByRole("radio", { name: "By relationship" }));
    expect(pages()).toBeNull();
    await showAllPeople();
    range("1–51 of 240 people");
  });

  it("never pages an organization of 100", async () => {
    renderList({ users: organizationOf(100), relationships: [] });
    await showAllPeople();
    expect(rowNames()).toHaveLength(100);
    expect(pages()).toBeNull();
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
    expect(screen.getByRole("button", { name: "Add member" })).toBeInTheDocument();
  });

  it("shows Add member to a coach who isn't an admin", () => {
    auth.isACoach = true;
    vi.mocked(useCurrentUserRole).mockReturnValue(member);
    renderList();
    expect(screen.getByRole("button", { name: "Add member" })).toBeInTheDocument();
  });

  it("hides Add member from a member who coaches no one", () => {
    vi.mocked(useCurrentUserRole).mockReturnValue(member);
    renderList();
    expect(screen.queryByRole("button", { name: "Add member" })).toBeNull();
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

describe("MembersList, folded rows below md", () => {
  it("folds All people rows into lead and activity", async () => {
    renderList();
    await showAllPeople();
    expect(foldedLine(rowCells("Jim Hodapp")[0])).toHaveTextContent("Admin · Active now");
    expect(foldedLine(rowCells("Mark Richardson")[0])).toHaveTextContent("Admin · 3 hours ago");
    expect(foldedLine(rowCells("Sarah Kim")[0])).toHaveTextContent(/^Coached by Jim \+3 · /);
    expect(foldedLine(rowCells("Tess Moreau")[0])).toHaveTextContent("No coach · Never logged in");
    expect(foldedLine(rowCells("Tess Moreau")[0])).toHaveClass("md:hidden");
  });

  it("folds By relationship top rows into role, activity and the short summary", () => {
    renderList();
    const jim = screen.getByRole("list", { name: "Members by relationship" }).firstElementChild as HTMLElement;
    expect(foldedLine(jim)).toHaveTextContent("Admin · Active now · Coaches 3");
  });

  it("folds By relationship child rows into the link and activity", () => {
    renderList();
    const marks = within(screen.getByRole("list", { name: "People Jim works with" }))
      .getAllByRole("listitem")
      .find((li) => li.querySelector("span.truncate")!.textContent === "Mark Richardson")!;
    expect(foldedLine(marks)).toHaveTextContent("Colleague · 3 hours ago");
  });

  it("leaves activity out of the folded line when it failed, and shows a bar while it loads", async () => {
    vi.mocked(useMemberActivity).mockReturnValue({ kind: "failed", retry: vi.fn() });
    const { unmount } = renderList();
    await showAllPeople();
    expect(foldedLine(rowCells("Mark Richardson")[0]).textContent).toBe("Admin");
    unmount();

    vi.mocked(useMemberActivity).mockReturnValue({ kind: "loading" });
    renderList();
    expect(foldedLine(rowCells("Mark Richardson")[0]).querySelector(".animate-pulse")).not.toBeNull();
  });

  it("hides the email below md and shortens the expired pill", async () => {
    renderList();
    await showAllPeople();
    expect(within(rowCells("Tess Moreau")[0]).getByText("tess@harbor.org")).toHaveClass("hidden", "md:block");
    expect(within(rowCells("Tess Moreau")[0]).getAllByText("Expired")[0]).toHaveClass("md:hidden");
  });

  it("moves the invite pill from the name line to the start of the folded line below sm", async () => {
    renderList();
    await showAllPeople();
    const cell = rowCells("Tess Moreau")[0];
    const [namePill, foldedPill] = within(cell).getAllByText("Expired").map((label) => label.parentElement!);
    expect(namePill).toHaveClass("max-sm:hidden");
    expect(foldedPill).toHaveClass("sm:hidden");
    expect(foldedLine(cell).firstElementChild).toBe(foldedPill);
  });
});

describe("MembersList on phones", () => {
  beforeEach(() => stubWidth(390));

  it("shortens Add member to Add and uses 44px controls", () => {
    renderList();
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add member" })).toBeNull();
    expect(screen.getByRole("button", { name: "Search members" })).toHaveClass("h-11", "w-11");
    expect(screen.getByRole("button", { name: "Role" })).toHaveClass("h-11", "w-11");
    expect(screen.getByRole("radiogroup", { name: "View" })).toHaveClass("w-full");
  });

  it("closes the search on blur, keeps the text, and marks the button", async () => {
    renderList();
    await search("sarah");
    fireEvent.blur(screen.getByRole("searchbox", { name: "Find a person" }), { relatedTarget: null });
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Search members" }).querySelector("[data-query-dot]")).not.toBeNull();
    expect(countLine()).toHaveTextContent("Acme · 1 of 9 people · 2 invited");
  });

  it("keeps the wide header from sm up", () => {
    stubWidth(700);
    renderList();
    expect(screen.getByRole("button", { name: "Add member" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search members" })).not.toHaveClass("h-11");
  });
});

function rowCells(name: string): HTMLElement[] {
  const body = within(screen.getByRole("table", { name: "Members" })).getAllByRole("rowgroup")[1];
  const row = within(body)
    .getAllByRole("row")
    .find((r) => within(r).getAllByRole("cell")[0].querySelector("span.truncate")!.textContent === name)!;
  return within(row).getAllByRole("cell");
}
