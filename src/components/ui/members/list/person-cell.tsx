import type { ReactNode } from "react";
import { cn } from "@/components/lib/utils";
import { PersonAvatar, type PersonAvatarSize } from "@/components/ui/avatar";
import { FoldedLine, type FoldedLineContent } from "@/components/ui/members/list/folded-line";
import { InvitePill } from "@/components/ui/members/list/invite-pill";
import { MemberCell } from "@/components/ui/members/list/member-cell";
import { MemberColumn } from "@/components/ui/members/list/member-columns";
import { RowSize } from "@/components/ui/members/list/member-row";
import type { MemberEntry } from "@/lib/members-list/people";
import { initialsOf } from "@/lib/people";
import type { Option } from "@/types/option";

export const AVATAR_SIZE: Record<RowSize, PersonAvatarSize> = { [RowSize.Top]: 36, [RowSize.Child]: 28 };

interface PersonCellProps {
  entry: MemberEntry;
  size: RowSize;
  /** Levels below a top row; each indents by the view's `--member-indent`, after its `--member-lead`. */
  depth: number;
  folded: FoldedLineContent;
  /** Set before the avatar: By relationship's chevron slot on top rows. */
  lead: Option<ReactNode>;
}

export function PersonCell({ entry, size, depth, folded, lead }: PersonCellProps) {
  const { user } = entry;
  const top = size === RowSize.Top;
  return (
    <MemberCell
      column={MemberColumn.Person}
      className={cn("min-w-0 items-center", top ? "gap-3.5" : "gap-3")}
      style={depth > 0 ? { paddingLeft: `calc(var(--member-lead) + var(--member-indent) * ${depth})` } : undefined}
    >
      {lead.some && lead.val}
      <PersonAvatar userId={entry.id} initials={initialsOf(user.first_name, user.last_name)} size={AVATAR_SIZE[size]} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className={cn("min-w-0 truncate font-medium text-foreground", top ? "text-sm" : "text-item")}>
            {entry.fullName}
          </span>
          {top && entry.isSelf && <span className="shrink-0 text-xs text-muted-foreground max-sm:hidden">You</span>}
          <InvitePill invite={entry.invite} className="max-sm:hidden" />
        </div>
        {top && <div className="mt-0.5 hidden truncate text-xs text-muted-foreground md:block">{entry.email}</div>}
        <FoldedLine {...folded} self={top && entry.isSelf} invite={entry.invite} />
      </div>
    </MemberCell>
  );
}
