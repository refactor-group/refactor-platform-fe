import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/components/lib/utils";
import { Button } from "@/components/ui/button";
import { ActivityCell, ActivityColumn, type ActivityCellState } from "@/components/ui/members/list/activity-cell";
import type { MemberRowContext } from "@/components/ui/members/list/all-people-view";
import type { FoldedLineContent } from "@/components/ui/members/list/folded-line";
import { MemberCell, RowSemantics } from "@/components/ui/members/list/member-cell";
import { MemberColumn } from "@/components/ui/members/list/member-columns";
import { MemberRow, ROW_ACTIONS, RowSize } from "@/components/ui/members/list/member-row";
import { PersonCell } from "@/components/ui/members/list/person-cell";
import { RelationshipCell, type RelationshipCellContent } from "@/components/ui/members/list/relationship-cell";
import { RoleCell } from "@/components/ui/members/list/role-cell";
import { RowMenu } from "@/components/ui/members/list/row-menu";
import { linkLabel, relationshipShort, roleLabel } from "@/lib/members-list/copy";
import type { MemberEntry } from "@/lib/members-list/people";
import { MembersView } from "@/lib/members-list/view";
import type { Id } from "@/types/general";
import { None, type Option, Some } from "@/types/option";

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
  const { entry, entries, size, depth, dimmed, relationship, collapse, activityOf, viewerRole, actions, onIntent } = props;
  const activity = activityOf(entry);
  return (
    <MemberRow view={MembersView.Relationship} size={size} semantics={RowSemantics.Plain} dimmed={dimmed}>
      <PersonCell
        entry={entry}
        size={size}
        depth={depth}
        folded={foldedLine(entry, entries, relationship, activity)}
        lead={size === RowSize.Top ? Some(<ChevronSlot name={entry.fullName} collapse={collapse} />) : None}
      />
      <RoleCell entry={entry} />
      <ActivityCell state={activity} column={ActivityColumn.LastActive} />
      <RelationshipCell content={relationship} />
      <MemberCell column={MemberColumn.Actions} className={cn("items-center justify-end", ROW_ACTIONS)}>
        <RowMenu entry={entry} viewerRole={viewerRole} actions={actions} onIntent={onIntent} />
      </MemberCell>
    </MemberRow>
  );
}

/** Top rows fold to role, activity and the short summary; child rows to their link and activity. */
function foldedLine(
  entry: MemberEntry,
  entries: ReadonlyMap<Id, MemberEntry>,
  relationship: RelationshipCellContent,
  activity: ActivityCellState
): FoldedLineContent {
  switch (relationship.kind) {
    case "link":
      return { lead: linkLabel(relationship.link), activity, trail: None };
    case "summary":
    case "pair": {
      const coaches = entry.coaches.map((id) => entries.get(id)!.firstName);
      const short = relationshipShort(entry.coachees.length, entry.colleagues.length, coaches);
      return { lead: roleLabel(entry.membership), activity, trail: short ? Some(short) : None };
    }
    default: {
      const _exhaustive: never = relationship;
      throw new Error(`Unhandled relationship cell: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** A top row's first 20px, empty when it has no toggle so every avatar lines up. */
function ChevronSlot({ name, collapse }: { name: string; collapse: Option<CollapseControl> }) {
  return collapse.some ? <CollapseButton name={name} {...collapse.val} /> : <span className="w-5 shrink-0" />;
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
      className="-mx-2 shrink-0 text-faint hover:text-ink-2 [&_svg]:size-[18px]"
    >
      {open ? <ChevronUp /> : <ChevronDown />}
    </Button>
  );
}
