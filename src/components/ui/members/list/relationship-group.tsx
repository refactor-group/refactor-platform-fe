import { useId } from "react";
import { cn } from "@/components/lib/utils";
import type { MemberRowContext } from "@/components/ui/members/list/all-people-view";
import { RelationshipChildren } from "@/components/ui/members/list/relationship-children";
import { ROW_RULE, RowSize } from "@/components/ui/members/list/member-row";
import { RelationshipRow } from "@/components/ui/members/list/relationship-row";
import type { FilteredGroup } from "@/lib/members-list/filter";
import { None, Some } from "@/types/option";

export enum GroupToggle {
  /** A search or filter holds every group open, chevrons hidden. */
  Held = "held",
  Open = "open",
  Collapsed = "collapsed",
}

interface RelationshipGroupProps extends MemberRowContext {
  group: FilteredGroup;
  toggle: GroupToggle;
  onToggle: () => void;
}

/** A top row and, beneath it, everyone in a relationship with that person. */
export function RelationshipGroup({ group, toggle, onToggle, ...context }: RelationshipGroupProps) {
  const listId = `${useId()}-people`;
  const entry = context.entries.get(group.head)!;
  const hasChildren = group.children.length > 0;
  return (
    <li className={cn(ROW_RULE, "py-1")}>
      <RelationshipRow
        entry={entry}
        size={RowSize.Top}
        depth={0}
        dimmed={group.dimmed}
        relationship={{ kind: "summary", text: group.summary }}
        collapse={
          hasChildren && toggle !== GroupToggle.Held
            ? Some({ open: toggle === GroupToggle.Open, controls: listId, onToggle })
            : None
        }
        {...context}
      />
      {hasChildren && (
        <RelationshipChildren
          id={Some(listId)}
          parent={entry}
          nodes={group.children}
          depth={1}
          hidden={toggle === GroupToggle.Collapsed}
          {...context}
        />
      )}
    </li>
  );
}
