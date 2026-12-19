import { cn } from "@/components/lib/utils";
import type { MemberRowContext } from "@/components/ui/members/list/all-people-view";
import { MemberIntentKind } from "@/components/ui/members/list/member-intent";
import { GroupToggle, RelationshipGroup } from "@/components/ui/members/list/relationship-group";
import { ROW_RULE, RowSize } from "@/components/ui/members/list/member-row";
import { RelationshipRow } from "@/components/ui/members/list/relationship-row";
import type { FilteredHierarchy } from "@/lib/members-list/filter";
import type { Id } from "@/types/general";
import { None, Some } from "@/types/option";
import { isAdminOrSuperAdmin } from "@/types/user";

interface RelationshipViewProps extends MemberRowContext {
  hierarchy: FilteredHierarchy;
  /** Group heads the viewer collapsed this session. */
  collapsed: ReadonlySet<Id>;
  onToggle: (head: Id) => void;
  filtering: boolean;
}

/** Groups of who works with whom, then everyone with no relationship yet (D5). */
export function RelationshipView({ hierarchy, collapsed, onToggle, filtering, ...context }: RelationshipViewProps) {
  const toggleOf = (head: Id) => {
    if (filtering) return GroupToggle.Held;
    return collapsed.has(head) ? GroupToggle.Collapsed : GroupToggle.Open;
  };
  // --member-lead: what children skip before their indent, the top rows' chevron slot and gap from md (none below).
  // --member-top-line: where a top row's children hang, the chevron's center below md and the avatar's from md.
  return (
    <div className="[--member-indent:28px] [--member-lead:0px] [--member-top-line:10px] md:[--member-indent:30px] md:[--member-lead:34px] md:[--member-top-line:52px]">
      {hierarchy.groups.length > 0 && (
        <ul aria-label="Members by relationship">
          {hierarchy.groups.map((group) => (
            <RelationshipGroup
              key={group.head}
              group={group}
              toggle={toggleOf(group.head)}
              onToggle={() => onToggle(group.head)}
              {...context}
            />
          ))}
        </ul>
      )}
      {hierarchy.unpaired.length > 0 && <UnpairedSection ids={hierarchy.unpaired} {...context} />}
    </div>
  );
}

function UnpairedSection({ ids, ...context }: MemberRowContext & { ids: Id[] }) {
  const canPair = isAdminOrSuperAdmin(context.viewerRole);
  const pair = (personId: Id) => () => context.onIntent({ kind: MemberIntentKind.Pair, personId });
  return (
    <div className={cn(ROW_RULE, "py-1")}>
      <h2 className="px-3 pb-0.5 pt-2 text-label font-medium text-muted-foreground">No relationships yet · {ids.length}</h2>
      <ul aria-label="No relationships yet" className="divide-y divide-hairline">
        {ids.map((id) => (
          <li key={id}>
            <RelationshipRow
              entry={context.entries.get(id)!}
              size={RowSize.Top}
              depth={0}
              dimmed={false}
              relationship={{ kind: "pair", onPair: canPair ? Some(pair(id)) : None }}
              collapse={None}
              {...context}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
