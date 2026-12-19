import { cn } from "@/components/lib/utils";
import { PersonAvatar, type PersonAvatarSize } from "@/components/ui/avatar";
import { InvitePill } from "@/components/ui/members/list/invite-pill";
import { MemberCell } from "@/components/ui/members/list/member-cell";
import { MemberColumn } from "@/components/ui/members/list/member-columns";
import { RowSize } from "@/components/ui/members/list/member-row";
import type { MemberEntry } from "@/lib/members-list/people";
import { initialsOf } from "@/lib/people";
import type { Option } from "@/types/option";

const AVATAR_SIZE: Record<RowSize, PersonAvatarSize> = { [RowSize.Top]: 36, [RowSize.Child]: 28 };

interface PersonCellProps {
  entry: MemberEntry;
  size: RowSize;
  /** Levels below a top row; each indents by the view's `--member-indent`. */
  depth: number;
  /** Admins can resend an expired invitation. */
  resend: Option<() => void>;
}

export function PersonCell({ entry, size, depth, resend }: PersonCellProps) {
  const { user } = entry;
  const top = size === RowSize.Top;
  return (
    <MemberCell
      column={MemberColumn.Person}
      className={cn("min-w-0 items-center", top ? "gap-3.5" : "gap-3")}
      style={depth > 0 ? { paddingLeft: `calc(var(--member-indent) * ${depth})` } : undefined}
    >
      <PersonAvatar userId={entry.id} initials={initialsOf(user.first_name, user.last_name)} size={AVATAR_SIZE[size]} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className={cn("truncate font-medium text-foreground", top ? "text-sm" : "text-item")}>
            {entry.fullName}
          </span>
          {top && entry.isSelf && <span className="shrink-0 text-xs text-muted-foreground">You</span>}
          <InvitePill invite={entry.invite} />
          {entry.invite === "expired" && resend.some && (
            <button
              type="button"
              onClick={() => resend.val()}
              className="shrink-0 rounded-sm text-label font-medium text-ink-2 underline underline-offset-[3px] transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Resend
            </button>
          )}
        </div>
        {top && <div className="mt-0.5 truncate text-xs text-muted-foreground">{entry.email}</div>}
      </div>
    </MemberCell>
  );
}
