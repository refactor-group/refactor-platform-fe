import { namePages } from "@/lib/name-range-pages";
import type { MemberEntry } from "./people";

const PAGED_ORGANIZATION_OVER = 100;
const PAGE_SIZE = 50;

export type MembersPage =
  | { kind: "all"; rows: MemberEntry[] }
  | { kind: "paged"; rows: MemberEntry[]; labels: string[]; current: number; rangeLabel: string };

/**
 * One page of the All people rows, paged by name only in a large organization with many results.
 * A signed-in person leading `rows` is pinned above the first page, outside the name ranges.
 */
export function pageMembers(rows: MemberEntry[], organizationTotal: number, page: number): MembersPage {
  if (organizationTotal <= PAGED_ORGANIZATION_OVER) return { kind: "all", rows };

  const pinned = rows.length > 0 && rows[0].isSelf ? rows.slice(0, 1) : [];
  const named = rows.slice(pinned.length);
  if (named.length <= PAGE_SIZE) return { kind: "all", rows };
  const pages = namePages(named, (entry) => entry.fullName, PAGE_SIZE);
  const current = Math.min(Math.max(page, 0), pages.length - 1);
  const { start, end } = pages[current];
  const first = current === 0 ? 1 : start + pinned.length + 1;

  return {
    kind: "paged",
    rows: [...(current === 0 ? pinned : []), ...named.slice(start, end)],
    labels: pages.map((p) => p.label),
    current,
    rangeLabel: `${first}–${end + pinned.length} of ${rows.length} people`,
  };
}
