import { MemberCell } from "@/components/ui/members/list/member-cell";
import { MemberColumn } from "@/components/ui/members/list/member-columns";
import { roleLabel } from "@/lib/members-list/copy";
import type { MemberEntry } from "@/lib/members-list/people";

export function RoleCell({ entry }: { entry: MemberEntry }) {
  return (
    <MemberCell column={MemberColumn.Role} className="items-center text-sm text-ink-2">
      {roleLabel(entry.membership)}
    </MemberCell>
  );
}
