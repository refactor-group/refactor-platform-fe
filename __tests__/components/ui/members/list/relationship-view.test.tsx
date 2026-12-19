import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { MemberIntentKind } from "@/components/ui/members/list/member-intent";
import { RelationshipView } from "@/components/ui/members/list/relationship-view";
import type { MemberActions } from "@/components/ui/members/list/use-member-actions";
import { filterHierarchy } from "@/lib/members-list/filter";
import { buildHierarchy } from "@/lib/members-list/hierarchy";
import { memberEntries } from "@/lib/members-list/people";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { Id } from "@/types/general";
import { Role, type User, type UserRoleState } from "@/types/user";
import { coaching, drawing, ORG, person } from "../../../../lib/members-list/fixtures";

const admin: UserRoleState = { status: "success", role: Role.Admin, hasAccess: true };
const member: UserRoleState = { status: "success", role: Role.User, hasAccess: true };

const actions: MemberActions = {
  changeRole: vi.fn(async () => {}),
  rolePending: vi.fn(() => false),
  resendInvite: vi.fn(async () => {}),
  removeFromOrganization: vi.fn(async () => true),
  deleteAccount: vi.fn(async () => true),
};

interface Options {
  users?: User[];
  relationships?: CoachingRelationshipWithUserNames[];
  viewer?: UserRoleState;
}

function Harness({ users, relationships, viewer, onIntent }: Required<Options> & { onIntent: () => void }) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<Id>>(new Set());
  const entries = memberEntries(users, relationships, ORG, "jim");
  const toggle = (head: Id) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(head)) next.add(head);
      return next;
    });
  return (
    <RelationshipView
      hierarchy={filterHierarchy(buildHierarchy(entries, "jim"), entries, () => true)}
      collapsed={collapsed}
      onToggle={toggle}
      filtering={false}
      entries={entries}
      activityOf={() => ({ kind: "failed" })}
      viewerRole={viewer}
      actions={actions}
      onIntent={onIntent}
    />
  );
}

function renderView({ users = drawing().users, relationships = drawing().relationships, viewer = admin }: Options = {}) {
  const onIntent = vi.fn();
  const view = render(<Harness users={users} relationships={relationships} viewer={viewer} onIntent={onIntent} />);
  return { onIntent, ...view };
}

const tree = () => screen.getByRole("list", { name: "Members by relationship" });
const groups = () => within(tree()).getAllByRole("listitem").filter((li) => li.parentElement === tree());
const nameOf = (item: HTMLElement) => item.querySelector("span.truncate")!.textContent;
const children = (name: string) =>
  within(screen.getByRole("list", { name })).getAllByRole("listitem").filter((li) => li.parentElement?.getAttribute("aria-label") === name);

describe("RelationshipView", () => {
  it("lists top rows by name with self first", () => {
    renderView();
    expect(groups().map(nameOf)).toEqual(["Jim Hodapp", "Mark Richardson", "Nina Park", "Omar Haddad"]);
  });

  it("shows each group's summary", () => {
    renderView();
    const [jim, mark, nina] = groups();
    expect(jim).toHaveTextContent("Coaches 3 people · 1 colleague");
    expect(mark).toHaveTextContent("Coaches 1 person · 1 colleague");
    expect(nina).toHaveTextContent("Coaches 1 person");
  });

  it("hangs children under a group with pills and notes", () => {
    renderView();
    const jims = children("People Jim works with");
    expect(jims.map(nameOf)).toEqual(["Ehab Bandar", "Priya Raman", "Sarah Kim", "Mark Richardson"]);
    expect(jims[0]).toHaveTextContent("Coaching");
    expect(jims[2]).toHaveTextContent("Also coached by Mark +2");
    expect(jims[3]).toHaveTextContent("Colleague");

    const ehabs = children("People Ehab works with");
    expect(ehabs.map(nameOf)).toEqual(["Caleb Ortiz"]);
    expect(ehabs[0]).toHaveTextContent("Coached by Ehab");
  });

  it("shows a colleague under both people", () => {
    renderView();
    expect(children("People Jim works with").map(nameOf)).toContain("Mark Richardson");
    expect(children("People Mark works with").map(nameOf)).toContain("Jim Hodapp");
  });

  it("heads the unpaired section with its count, and Pair emits an intent", async () => {
    const { onIntent } = renderView();
    expect(screen.getByRole("heading", { name: "No relationships yet · 1" })).toBeInTheDocument();
    const unpaired = screen.getByRole("list", { name: "No relationships yet" });
    expect(within(unpaired).getAllByRole("listitem").map(nameOf)).toEqual(["Tess Moreau"]);
    await userEvent.setup().click(within(unpaired).getByRole("button", { name: /Pair with someone/ }));
    expect(onIntent).toHaveBeenCalledWith({ kind: MemberIntentKind.Pair, personId: "tess" });
  });

  it("offers Pair only to admins", () => {
    renderView({ viewer: member });
    const unpaired = screen.getByRole("list", { name: "No relationships yet" });
    expect(within(unpaired).queryByRole("button", { name: /Pair with someone/ })).toBeNull();
  });

  it("collapses and expands a group", async () => {
    renderView();
    const user = userEvent.setup();
    const collapse = screen.getByRole("button", { name: "Collapse Jim Hodapp's people" });
    const list = screen.getByRole("list", { name: "People Jim works with" });
    expect(collapse).toHaveAttribute("aria-expanded", "true");
    expect(collapse).toHaveAttribute("aria-controls", list.id);

    await user.click(collapse);
    expect(list).not.toBeVisible();
    const expand = screen.getByRole("button", { name: "Expand Jim Hodapp's people" });
    expect(expand).toHaveAttribute("aria-expanded", "false");
    expect(expand).toHaveAttribute("aria-controls", list.id);

    await user.click(expand);
    expect(screen.getByRole("list", { name: "People Jim works with" })).toBeVisible();
  });

  it("shows no chevron on a self row without children", () => {
    const jim = person("jim", "Jim", "Hodapp", { admin: true });
    const mark = person("mark", "Mark", "Richardson");
    renderView({ users: [jim, mark], relationships: [coaching(mark, jim)] });
    expect(groups()[0]).toHaveTextContent("Coached by Mark");
    expect(screen.queryByRole("button", { name: "Collapse Jim Hodapp's people" })).toBeNull();
    expect(screen.getByRole("button", { name: "Collapse Mark Richardson's people" })).toBeInTheDocument();
  });

  it("labels cells for screen readers and uses no table roles", () => {
    renderView();
    const jim = groups()[0];
    expect(within(jim).getAllByText("Role:", { exact: false })[0]).toHaveClass("sr-only");
    expect(within(jim).getAllByText("Last active:", { exact: false })[0]).toHaveClass("sr-only");
    expect(within(jim).getAllByText("Relationship:", { exact: false })[0]).toHaveClass("sr-only");
    expect(screen.queryByRole("row")).toBeNull();
    expect(screen.queryByRole("cell")).toBeNull();
  });
});
