import { createContext, useContext, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/components/lib/utils";
import { columnLabel, columnVisibility, MemberColumn } from "@/components/ui/members/list/member-columns";

/** Table rows and cells for All people; plain markup inside By relationship's lists (D5). */
export enum RowSemantics {
  Table = "table",
  Plain = "plain",
}

export const RowSemanticsContext = createContext(RowSemantics.Table);

/** Plain cells name their column for screen readers, since that view's header is hidden. */
const NO_SR_LABEL = new Set([MemberColumn.Person, MemberColumn.Actions]);

interface MemberCellProps extends Pick<ComponentProps<"div">, "title" | "style"> {
  column: MemberColumn;
  className: string;
  children: ReactNode;
}

export function MemberCell({ column, className, title, style, children }: MemberCellProps) {
  const plain = useContext(RowSemanticsContext) === RowSemantics.Plain;
  return (
    <div
      role={plain ? undefined : "cell"}
      title={title}
      style={style}
      className={cn(columnVisibility(column), className)}
    >
      {plain && !NO_SR_LABEL.has(column) && <span className="sr-only">{columnLabel(column)}: </span>}
      {children}
    </div>
  );
}
