import { cn } from "@/components/lib/utils";
import { ActivityCell, ActivityColumn, type ActivityCellState } from "@/components/ui/members/list/activity-cell";
import { CoachedByCell } from "@/components/ui/members/list/coached-by-cell";
import { columnVisibility, MemberColumn } from "@/components/ui/members/list/member-columns";
import { MembersView } from "@/lib/members-list/view";
import type { MemberIntent } from "@/components/ui/members/list/member-intent";
import { MemberRow, ROW_ACTIONS, RowSize } from "@/components/ui/members/list/member-row";
import { PersonCell } from "@/components/ui/members/list/person-cell";
import { RowMenu } from "@/components/ui/members/list/row-menu";
import type { MemberActions } from "@/components/ui/members/list/use-member-actions";
import { roleLabel } from "@/lib/members-list/copy";
import type { MemberEntry } from "@/lib/members-list/people";
import type { Id } from "@/types/general";
import { None, Some } from "@/types/option";
import { isAdminOrSuperAdmin, type UserRoleState } from "@/types/user";

export interface MemberRowContext {
  entries: ReadonlyMap<Id, MemberEntry>;
  activityOf: (entry: MemberEntry) => ActivityCellState;
  viewerRole: UserRoleState;
  actions: MemberActions;
  onIntent: (intent: MemberIntent) => void;
}

interface AllPeopleViewProps extends MemberRowContext {
  /** Already filtered, self first, then by name. */
  rows: MemberEntry[];
}

/** The body of the All people table; the panel draws the table and its column header. */
export function AllPeopleView({ rows, ...context }: AllPeopleViewProps) {
  return (
    <div role="rowgroup">
      {rows.map((entry) => (
        <AllPeopleRow key={entry.id} entry={entry} {...context} />
      ))}
    </div>
  );
}

function AllPeopleRow({ entry, entries, activityOf, viewerRole, actions, onIntent }: MemberRowContext & { entry: MemberEntry }) {
  const activity = activityOf(entry);
  const canResend = isAdminOrSuperAdmin(viewerRole);
  return (
    <MemberRow view={MembersView.AllPeople} size={RowSize.Top}>
      <PersonCell entry={entry} resend={canResend ? Some(() => void actions.resendInvite(entry)) : None} />
      <div role="cell" className={cn(columnVisibility(MemberColumn.Role), "items-center text-sm text-ink-2")}>
        {roleLabel(entry.membership)}
      </div>
      <ActivityCell state={activity} column={ActivityColumn.LastActive} />
      <ActivityCell state={activity} column={ActivityColumn.LastLogin} />
      <CoachedByCell coachFullNames={entry.coaches.map((id) => entries.get(id)!.fullName)} />
      <div role="cell" className={cn(columnVisibility(MemberColumn.Actions), "items-center justify-end", ROW_ACTIONS)}>
        <RowMenu entry={entry} viewerRole={viewerRole} actions={actions} onIntent={onIntent} />
      </div>
    </MemberRow>
  );
}

