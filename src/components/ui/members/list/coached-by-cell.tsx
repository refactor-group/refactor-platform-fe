import { coachedByCell } from "@/lib/members-list/copy";
import { MemberCell } from "@/components/ui/members/list/member-cell";
import { MemberColumn } from "@/components/ui/members/list/member-columns";

interface CoachedByCellProps {
  coachFullNames: string[];
}

export function CoachedByCell({ coachFullNames }: CoachedByCellProps) {
  const text = coachedByCell(coachFullNames);
  return (
    <MemberCell column={MemberColumn.CoachedBy} title={text} className="min-w-0 items-center text-sm text-ink-2">
      <span className="truncate">{text}</span>
    </MemberCell>
  );
}
