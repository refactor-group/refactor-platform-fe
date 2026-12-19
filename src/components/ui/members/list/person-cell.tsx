import { cn } from "@/components/lib/utils";
import { PersonAvatar } from "@/components/ui/avatar";
import { InvitePill } from "@/components/ui/members/list/invite-pill";
import { columnVisibility, MemberColumn } from "@/components/ui/members/list/member-columns";
import type { MemberEntry } from "@/lib/members-list/people";
import { initialsOf } from "@/lib/people";
import type { Option } from "@/types/option";

interface PersonCellProps {
  entry: MemberEntry;
  /** Admins can resend an expired invitation. */
  resend: Option<() => void>;
}

export function PersonCell({ entry, resend }: PersonCellProps) {
  const { user } = entry;
  return (
    <div role="cell" className={cn(columnVisibility(MemberColumn.Person), "min-w-0 items-center gap-3.5")}>
      <PersonAvatar userId={entry.id} initials={initialsOf(user.first_name, user.last_name)} size={36} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">{entry.fullName}</span>
          {entry.isSelf && <span className="shrink-0 text-xs text-muted-foreground">You</span>}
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
        <div className="mt-0.5 truncate text-xs text-muted-foreground">{entry.email}</div>
      </div>
    </div>
  );
}
