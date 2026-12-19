import { describe, expect, it } from "vitest";
import type { User } from "@/types/user";
import {
  countMatches,
  filterHierarchy,
  filterPeople,
  isFiltering,
  matchesQuery,
  matchesRole,
  memberMatcher,
  roleCounts,
  RoleFilter,
  type FilteredNode,
} from "@/lib/members-list/filter";
import { buildHierarchy } from "@/lib/members-list/hierarchy";
import { entriesInOrder, memberEntries } from "@/lib/members-list/people";
import { ORG, drawing, person } from "./fixtures";

function setup(selfId = "jim") {
  const { users, relationships } = drawing();
  const entries = memberEntries(users, relationships, ORG, selfId);
  return { entries, hierarchy: buildHierarchy(entries, selfId) };
}

const shape = (nodes: FilteredNode[]): unknown[] =>
  nodes.map((n) => ({ id: n.personId, dimmed: n.dimmed, children: shape(n.children) }));

describe("matchesQuery", () => {
  const { entries } = setup();
  const sarah = entries.get("sarah")!;

  it.each(["sar", "SARAH", "kim", "sarah kim", "lumen.dev", "  sar  ", ""])("matches %j", (query) => {
    expect(matchesQuery(sarah, query)).toBe(true);
  });

  it("does not match someone else's name", () => {
    expect(matchesQuery(sarah, "ehab")).toBe(false);
  });

  it("matches the display name and ignores accents", () => {
    const u = person("e", "Émile", "Zola", { displayName: "Mimi" });
    const entry = memberEntries([u], [], ORG, "x").get("e")!;
    expect(matchesQuery(entry, "emile")).toBe(true);
    expect(matchesQuery(entry, "mimi")).toBe(true);
  });

  it("searches people the backend sends without a display name", () => {
    const u = { ...person("n", "Nora", "Lee"), display_name: null } as unknown as User;
    const entry = memberEntries([u], [], ORG, "x").get("n")!;
    expect(matchesQuery(entry, "nora")).toBe(true);
    expect(matchesQuery(entry, "zed")).toBe(false);
  });
});

describe("matchesRole", () => {
  const { entries } = setup();
  it("splits admins from members", () => {
    expect(matchesRole(entries.get("jim")!, RoleFilter.Admins)).toBe(true);
    expect(matchesRole(entries.get("jim")!, RoleFilter.Members)).toBe(false);
    expect(matchesRole(entries.get("sarah")!, RoleFilter.Members)).toBe(true);
    expect(matchesRole(entries.get("sarah")!, RoleFilter.All)).toBe(true);
  });
});

describe("isFiltering", () => {
  it("is on with a non-blank query or a role", () => {
    expect(isFiltering("", RoleFilter.All)).toBe(false);
    expect(isFiltering("   ", RoleFilter.All)).toBe(false);
    expect(isFiltering("a", RoleFilter.All)).toBe(true);
    expect(isFiltering("", RoleFilter.Admins)).toBe(true);
  });
});

describe("filterHierarchy", () => {
  it("keeps a match everywhere it appears, under dimmed top rows", () => {
    const { entries, hierarchy } = setup();
    const filtered = filterHierarchy(hierarchy, entries, memberMatcher("sar", RoleFilter.Members));
    expect(filtered.groups.map((g) => ({ head: g.head, dimmed: g.dimmed }))).toEqual([
      { head: "jim", dimmed: true },
      { head: "mark", dimmed: true },
      { head: "nina", dimmed: true },
      { head: "omar", dimmed: true },
    ]);
    for (const g of filtered.groups) {
      expect(shape(g.children)).toEqual([{ id: "sarah", dimmed: false, children: [] }]);
    }
    expect(filtered.unpaired).toEqual([]);
  });

  it("keeps and dims every ancestor of a nested match", () => {
    const { entries, hierarchy } = setup();
    const filtered = filterHierarchy(hierarchy, entries, memberMatcher("caleb", RoleFilter.All));
    expect(filtered.groups.map((g) => g.head)).toEqual(["jim"]);
    expect(shape(filtered.groups[0].children)).toEqual([
      { id: "ehab", dimmed: true, children: [{ id: "caleb", dimmed: false, children: [] }] },
    ]);
  });

  it("shows a matching top row without its unmatched people", () => {
    const { entries, hierarchy } = setup();
    const filtered = filterHierarchy(hierarchy, entries, memberMatcher("jim", RoleFilter.All));
    const jim = filtered.groups.find((g) => g.head === "jim")!;
    expect(jim.dimmed).toBe(false);
    expect(jim.children).toEqual([]);
    const mark = filtered.groups.find((g) => g.head === "mark")!;
    expect(mark.dimmed).toBe(true);
    expect(shape(mark.children)).toEqual([{ id: "jim", dimmed: false, children: [] }]);
  });

  it("filters the unpaired section", () => {
    const { entries, hierarchy } = setup();
    expect(filterHierarchy(hierarchy, entries, memberMatcher("tess", RoleFilter.All)).unpaired).toEqual(["tess"]);
    expect(filterHierarchy(hierarchy, entries, memberMatcher("", RoleFilter.Admins)).unpaired).toEqual([]);
  });

  it("keeps everything, undimmed, with nothing to match", () => {
    const { entries, hierarchy } = setup();
    const filtered = filterHierarchy(hierarchy, entries, memberMatcher("", RoleFilter.All));
    expect(filtered.groups).toHaveLength(hierarchy.groups.length);
    expect(filtered.groups.every((g) => !g.dimmed)).toBe(true);
    expect(filtered.groups[0].summary).toBe("Coaches 3 people · 1 colleague");
  });
});

describe("filterPeople, roleCounts, countMatches", () => {
  it("keeps the signed-in person first", () => {
    const { entries } = setup("sarah");
    const people = filterPeople(entriesInOrder(entries), memberMatcher("ar", RoleFilter.All));
    expect(people.map((p) => p.firstName)).toEqual(["Sarah", "Ehab", "Mark", "Nina", "Omar", "Tess"]);
  });

  it("counts roles over the whole organization", () => {
    const { entries } = setup();
    expect(roleCounts(entries)).toEqual({ all: 9, admins: 2, members: 7 });
  });

  it("counts people, not appearances", () => {
    const { entries } = setup();
    expect(countMatches(entries, memberMatcher("sarah", RoleFilter.All))).toBe(1);
    expect(countMatches(entries, memberMatcher("", RoleFilter.Admins))).toBe(2);
  });
});
