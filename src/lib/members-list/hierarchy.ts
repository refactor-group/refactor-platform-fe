import type { Id } from "@/types/general";
import { None, Some, type Option } from "@/types/option";
import { entriesInOrder, inAnyRelationship, LinkKind, type MemberEntry } from "./people";
import { relationshipSummary } from "./copy";

export { LinkKind } from "./people";

export interface MemberNode {
  /** The path of ids to this appearance; a person can appear more than once. */
  key: string;
  personId: Id;
  link: LinkKind;
  note: Option<string>;
  children: MemberNode[];
}

export interface MemberGroup {
  head: Id;
  summary: string;
  children: MemberNode[];
}

export interface Hierarchy {
  groups: MemberGroup[];
  unpaired: Id[];
}

type Entries = ReadonlyMap<Id, MemberEntry>;

const firstNames = (entries: Entries, ids: Id[]) => ids.map((id) => entries.get(id)!.firstName);

function nodeNote(entries: Entries, person: MemberEntry, parentId: Id, depth: number): Option<string> {
  const others = person.coaches.filter((id) => id !== parentId);
  if (others.length > 0) {
    const rest = others.length > 1 ? ` +${others.length - 1}` : "";
    return Some(`Also coached by ${entries.get(others[0])!.firstName}${rest}`);
  }
  return depth >= 2 ? Some(`Coached by ${entries.get(parentId)!.firstName}`) : None;
}

/** Everyone a group under each root shows, given who the roots are. */
function reachedFrom(entries: Entries, roots: ReadonlySet<Id>): Set<Id> {
  const reached = new Set<Id>(roots);
  const expand = [...roots];
  while (expand.length > 0) {
    const person = entries.get(expand.pop()!)!;
    for (const id of person.coachees) {
      if (!reached.has(id) && !roots.has(id)) expand.push(id);
      reached.add(id);
    }
    person.colleagues.forEach((id) => reached.add(id));
  }
  return reached;
}

/** People with no coach, plus the signed-in person, plus one person per coaching cycle. */
function rootsOf(entries: Entries, ordered: MemberEntry[], selfId: Id): Set<Id> {
  const paired = ordered.filter(inAnyRelationship);
  const roots = new Set(paired.filter((e) => e.id === selfId || e.coaches.length === 0).map((e) => e.id));
  for (;;) {
    const reached = reachedFrom(entries, roots);
    const unreached = paired.find((e) => !reached.has(e.id));
    if (!unreached) return roots;
    roots.add(unreached.id);
  }
}

/** Builds a tree in which only Coaching nodes of non-root people expand, and no one repeats on a branch. */
function treeBuilder(entries: Entries, roots: ReadonlySet<Id>) {
  const childrenOf = (parent: MemberEntry, parentKey: string, path: ReadonlySet<Id>, depth: number): MemberNode[] => {
    const coaching = parent.coachees
      .filter((id) => !path.has(id))
      .map((id): MemberNode => {
        const key = `${parentKey}/${id}`;
        const person = entries.get(id)!;
        return {
          key,
          personId: id,
          link: LinkKind.Coaching,
          note: nodeNote(entries, person, parent.id, depth),
          children: roots.has(id) ? [] : childrenOf(person, key, new Set(path).add(id), depth + 1),
        };
      });
    const colleagues = parent.colleagues
      .filter((id) => !path.has(id))
      .map((id): MemberNode => ({
        key: `${parentKey}/${id}`,
        personId: id,
        link: LinkKind.Colleague,
        note: None,
        children: [],
      }));
    return [...coaching, ...colleagues];
  };
  return childrenOf;
}

export function buildHierarchy(entries: Entries, selfId: Id): Hierarchy {
  const ordered = entriesInOrder(entries);
  const roots = rootsOf(entries, ordered, selfId);
  const childrenOf = treeBuilder(entries, roots);

  const groups = ordered
    .filter((e) => roots.has(e.id))
    .map(
      (head): MemberGroup => ({
        head: head.id,
        summary: relationshipSummary(head.coachees.length, head.colleagues.length, firstNames(entries, head.coaches)),
        children: childrenOf(head, head.id, new Set([head.id]), 1),
      })
    );
  const unpaired = ordered.filter((e) => !inAnyRelationship(e)).map((e) => e.id);
  return { groups, unpaired };
}
