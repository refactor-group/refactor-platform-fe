import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/components/lib/utils";
import { Button } from "@/components/ui/button";
import { ActivityCell, ActivityColumn } from "@/components/ui/members/list/activity-cell";
import type { MemberRowContext } from "@/components/ui/members/list/all-people-view";
import { MemberCell, RowSemantics } from "@/components/ui/members/list/member-cell";
import { MemberColumn } from "@/components/ui/members/list/member-columns";
import { MemberRow, ROW_ACTIONS, RowSize } from "@/components/ui/members/list/member-row";
import { PersonCell } from "@/components/ui/members/list/person-cell";
import { RelationshipCell, type RelationshipCellContent } from "@/components/ui/members/list/relationship-cell";
import { RoleCell } from "@/components/ui/members/list/role-cell";
import { RowMenu } from "@/components/ui/members/list/row-menu";
import type { MemberEntry } from "@/lib/members-list/people";
import { MembersView } from "@/lib/members-list/view";
import { None, type Option, Some } from "@/types/option";
import { isAdminOrSuperAdmin } from "@/types/user";

export interface CollapseControl {
  open: boolean;
  controls: string;
  onToggle: () => void;
}

interface RelationshipRowProps extends MemberRowContext {
  entry: MemberEntry;
  size: RowSize;
  /** Levels below a top row. */
  depth: number;
  dimmed: boolean;
  relationship: RelationshipCellContent;
  collapse: Option<CollapseControl>;
}

/** One appearance of a person in By relationship. */
export function RelationshipRow(props: RelationshipRowProps) {
  const { entry, size, depth, dimmed, relationship, collapse, activityOf, viewerRole, actions, onIntent } = props;
  const canResend = isAdminOrSuperAdmin(viewerRole);
  return (
    <MemberRow view={MembersView.Relationship} size={size} semantics={RowSemantics.Plain} dimmed={dimmed}>
      <PersonCell
        entry={entry}
        size={size}
        depth={depth}
        resend={canResend ? Some(() => void actions.resendInvite(entry)) : None}
      />
      <RoleCell entry={entry} />
      <ActivityCell state={activityOf(entry)} column={ActivityColumn.LastActive} />
      <RelationshipCell content={relationship} />
      <MemberCell column={MemberColumn.Actions} className={cn("items-center justify-end gap-3.5", ROW_ACTIONS)}>
        {collapse.some && <CollapseButton name={entry.fullName} {...collapse.val} />}
        <RowMenu entry={entry} viewerRole={viewerRole} actions={actions} onIntent={onIntent} />
      </MemberCell>
    </MemberRow>
  );
}

function CollapseButton({ name, open, controls, onToggle }: CollapseControl & { name: string }) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`${open ? "Collapse" : "Expand"} ${name}'s people`}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className="text-faint hover:text-ink-2 [&_svg]:size-[18px]"
    >
      {open ? <ChevronUp /> : <ChevronDown />}
    </Button>
  );
}
