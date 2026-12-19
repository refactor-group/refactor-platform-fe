import { cn } from "@/components/lib/utils";
import { coachedByCell } from "@/lib/members-list/copy";
import { columnVisibility, MemberColumn } from "@/components/ui/members/list/member-columns";

interface CoachedByCellProps {
  coachFullNames: string[];
}

export function CoachedByCell({ coachFullNames }: CoachedByCellProps) {
  const text = coachedByCell(coachFullNames);
  return (
    <div
      role="cell"
      title={text}
      className={cn(columnVisibility(MemberColumn.CoachedBy), "min-w-0 items-center text-sm text-ink-2")}
    >
      <span className="truncate">{text}</span>
    </div>
  );
}
