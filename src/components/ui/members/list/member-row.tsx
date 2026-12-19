import type { ReactNode } from "react";
import { cn } from "@/components/lib/utils";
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
  /** The row's cells, in the view's column order. */
  children: ReactNode;
}

export function MemberRow({ view, size, children }: MemberRowProps) {
  return (
    <div className="border-t border-hairline">
      <div
        role="row"
        className={cn(
          "group grid items-center rounded-lg transition-colors duration-150 hover:bg-well motion-reduce:transition-none",
          MEMBER_COLUMNS[view].grid,
          MEMBER_GRID_SPACING,
          ROW_HEIGHT[size]
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** Hover-revealed row controls: shown on hover or keyboard focus where the device can hover, always on touch. */
export const ROW_ACTIONS = cn(
  "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:transition-opacity",
  "[@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-has-[:focus-visible]:opacity-100",
  "[&:has([data-state=open])]:opacity-100"
);
