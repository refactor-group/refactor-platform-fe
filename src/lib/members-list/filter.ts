import type { Id } from "@/types/general";
import { isAdminMembership, RoleFilter, type MemberEntry } from "./people";
import type { Hierarchy, MemberNode } from "./hierarchy";

export { RoleFilter } from "./people";

export type MemberMatch = (entry: MemberEntry) => boolean;

/** A kept node that doesn't match itself, only through someone beneath it, is dimmed. */
export type FilteredNode = Omit<MemberNode, "children"> & { dimmed: boolean; children: FilteredNode[] };

export interface FilteredGroup {
  head: Id;
  summary: string;
  dimmed: boolean;
  children: FilteredNode[];
}

export interface FilteredHierarchy {
  groups: FilteredGroup[];
  unpaired: Id[];
}

export interface RoleCounts {
  all: number;
  admins: number;
  members: number;
}

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function matchesQuery(entry: MemberEntry, query: string): boolean {
  const needle = fold(query.trim());
  if (needle === "") return true;
  const { first_name, last_name, display_name } = entry.user;
  // display_name arrives as null when unset, whatever User's type says.
  const fields: unknown[] = [first_name, last_name, entry.fullName, display_name, entry.email];
  return fields.some((field) => typeof field === "string" && fold(field).includes(needle));
}

export function matchesRole(entry: MemberEntry, role: RoleFilter): boolean {
  switch (role) {
    case RoleFilter.All:
      return true;
    case RoleFilter.Admins:
      return isAdminMembership(entry.membership);
    case RoleFilter.Members:
      return !isAdminMembership(entry.membership);
    default: {
      const _exhaustive: never = role;
      throw new Error(`Unhandled role filter: ${_exhaustive}`);
    }
  }
}

export const memberMatcher =
  (query: string, role: RoleFilter): MemberMatch =>
  (entry) =>
    matchesQuery(entry, query) && matchesRole(entry, role);

export const isFiltering = (query: string, role: RoleFilter): boolean =>
  query.trim() !== "" || role !== RoleFilter.All;

/** Keeps everyone who matches, wherever they appear, under their dimmed ancestors. */
export function filterHierarchy(
  hierarchy: Hierarchy,
  entries: ReadonlyMap<Id, MemberEntry>,
  match: MemberMatch
): FilteredHierarchy {
  const matches = (id: Id) => {
    const entry = entries.get(id);
    return entry !== undefined && match(entry);
  };
  const filterNodes = (nodes: MemberNode[]): FilteredNode[] =>
    nodes.flatMap((node) => {
      const children = filterNodes(node.children);
      const hit = matches(node.personId);
      return hit || children.length > 0 ? [{ ...node, dimmed: !hit, children }] : [];
    });

  const groups = hierarchy.groups.flatMap((group) => {
    const children = filterNodes(group.children);
    const hit = matches(group.head);
    return hit || children.length > 0 ? [{ ...group, dimmed: !hit, children }] : [];
  });
  return { groups, unpaired: hierarchy.unpaired.filter(matches) };
}

export const filterPeople = (people: MemberEntry[], match: MemberMatch): MemberEntry[] => people.filter(match);

export function roleCounts(entries: ReadonlyMap<Id, MemberEntry>): RoleCounts {
  const all = entries.size;
  const admins = countMatches(entries, (e) => isAdminMembership(e.membership));
  return { all, admins, members: all - admins };
}

export function countMatches(entries: ReadonlyMap<Id, MemberEntry>, match: MemberMatch): number {
  let count = 0;
  for (const entry of entries.values()) if (match(entry)) count++;
  return count;
}
