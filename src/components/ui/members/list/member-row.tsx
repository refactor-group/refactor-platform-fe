import type { ReactNode } from "react";
import { cn } from "@/components/lib/utils";
import { RowSemantics, RowSemanticsContext } from "@/components/ui/members/list/member-cell";
import {
  MEMBER_COLUMNS,
  MEMBER_GRID_SPACING,
} from "@/components/ui/members/list/member-columns";
import type { MembersView } from "@/lib/members-list/view";

export enum RowSize {
  Top = "top",
  Child = "child",
}

const ROW_HEIGHT: Record<RowSize, string> = {
  [RowSize.Top]: "min-h-[60px]",
  [RowSize.Child]: "min-h-12",
};

interface MemberRowProps {
  view: MembersView;
  size: RowSize;
  semantics: RowSemantics;
  /** Kept only for someone beneath it who matches a search or filter. */
  dimmed: boolean;
  /** The row's cells, in the view's column order. */
  children: ReactNode;
}

/** Table rows draw their own hairline; plain rows leave separators to their list. */
export function MemberRow({ view, size, semantics, dimmed, children }: MemberRowProps) {
  const table = semantics === RowSemantics.Table;
  const row = (
    <div
      role={table ? "row" : undefined}
      className={cn(
        "group grid items-center rounded-lg transition-[background-color,opacity] duration-150 hover:bg-well motion-reduce:transition-none",
        MEMBER_COLUMNS[view].grid,
        MEMBER_GRID_SPACING,
        ROW_HEIGHT[size],
        dimmed && "opacity-[0.45]"
      )}
    >
      <RowSemanticsContext.Provider value={semantics}>{children}</RowSemanticsContext.Provider>
    </div>
  );
  return table ? <div className={ROW_RULE}>{row}</div> : row;
}

/** The hairline above a row or group; below md no column header sits above the first, so it has none. */
export const ROW_RULE = "border-t border-hairline max-md:first:border-t-0";

/** Hover-revealed row controls: from md, shown on hover or keyboard focus where the device can hover; always below md and on touch. */
export const ROW_ACTIONS = cn(
  "[@media(hover:hover)_and_(min-width:768px)]:opacity-0 [@media(hover:hover)_and_(min-width:768px)]:transition-opacity",
  "[@media(hover:hover)_and_(min-width:768px)]:group-hover:opacity-100",
  "[@media(hover:hover)_and_(min-width:768px)]:group-has-[:focus-visible]:opacity-100",
  "[&:has([data-state=open])]:opacity-100"
);
