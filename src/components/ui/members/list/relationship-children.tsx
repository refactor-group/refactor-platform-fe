import type { CSSProperties } from "react";
import type { MemberRowContext } from "@/components/ui/members/list/all-people-view";
import { RowSize } from "@/components/ui/members/list/member-row";
import { AVATAR_SIZE } from "@/components/ui/members/list/person-cell";
import { RelationshipRow } from "@/components/ui/members/list/relationship-row";
import type { FilteredNode } from "@/lib/members-list/filter";
import type { MemberEntry } from "@/lib/members-list/people";
import { None, type Option } from "@/types/option";

interface RelationshipChildrenProps extends MemberRowContext {
  /** Set on a group's list, which its collapse button controls. */
  id: Option<string>;
  parent: MemberEntry;
  nodes: FilteredNode[];
  /** The children's level below the top row, from 1. */
  depth: number;
  hidden: boolean;
}

// After the row padding (12px): under a top row, the view's --member-top-line; deeper, the parent avatar's center.
const connectorAt = (depth: number) => {
  const parentRadius = AVATAR_SIZE[RowSize.Child] / 2;
  const line =
    depth === 1
      ? "var(--member-top-line)"
      : `var(--member-lead) + var(--member-indent) * ${depth - 1} + ${parentRadius}px`;
  return { "--member-connector": `calc(12px + ${line})` } as CSSProperties;
};

/** One level of the tree under a person, on a 1px connector line. */
export function RelationshipChildren({ id, parent, nodes, depth, hidden, ...context }: RelationshipChildrenProps) {
  return (
    <ul
      id={id.some ? id.val : undefined}
      hidden={hidden}
      aria-label={`People ${parent.firstName} works with`}
      style={connectorAt(depth)}
      className="relative before:pointer-events-none before:absolute before:inset-y-0 before:left-[var(--member-connector)] before:w-px before:bg-border before:content-['']"
    >
      {nodes.map((node) => (
        <ChildItem key={node.key} node={node} depth={depth} {...context} />
      ))}
    </ul>
  );
}

function ChildItem({ node, depth, ...context }: MemberRowContext & { node: FilteredNode; depth: number }) {
  const entry = context.entries.get(node.personId)!;
  return (
    <li>
      <RelationshipRow
        entry={entry}
        size={RowSize.Child}
        depth={depth}
        dimmed={node.dimmed}
        relationship={{ kind: "link", link: node.link, note: node.note }}
        collapse={None}
        {...context}
      />
      {node.children.length > 0 && (
        <RelationshipChildren
          id={None}
          parent={entry}
          nodes={node.children}
          depth={depth + 1}
          hidden={false}
          {...context}
        />
      )}
    </li>
  );
}
