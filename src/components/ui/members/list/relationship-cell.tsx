import { Plus } from "lucide-react";
import { LinkPill } from "@/components/ui/members/list/link-pill";
import { MemberCell } from "@/components/ui/members/list/member-cell";
import { MemberColumn } from "@/components/ui/members/list/member-columns";
import type { LinkKind } from "@/lib/members-list/people";
import type { Option } from "@/types/option";

export type RelationshipCellContent =
  | { kind: "summary"; text: string }
  | { kind: "link"; link: LinkKind; note: Option<string> }
  /** Admins only; others see an empty cell. */
  | { kind: "pair"; onPair: Option<() => void> };

export function RelationshipCell({ content }: { content: RelationshipCellContent }) {
  return (
    <MemberCell column={MemberColumn.Relationship} className="min-w-0 items-center gap-2.5 text-sm text-ink-2">
      <RelationshipValue content={content} />
    </MemberCell>
  );
}

function RelationshipValue({ content }: { content: RelationshipCellContent }) {
  switch (content.kind) {
    case "summary":
      return (
        <span className="truncate" title={content.text}>
          {content.text}
        </span>
      );
    case "link":
      return (
        <>
          <LinkPill link={content.link} />
          {content.note.some && <span className="truncate text-xs text-muted-foreground">{content.note.val}</span>}
        </>
      );
    case "pair":
      return content.onPair.some ? <PairButton onPair={content.onPair.val} /> : null;
    default: {
      const _exhaustive: never = content;
      throw new Error(`Unhandled relationship cell: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function PairButton({ onPair }: { onPair: () => void }) {
  return (
    <button
      type="button"
      onClick={onPair}
      className="inline-flex items-center gap-1.5 rounded-sm text-item font-medium text-ink-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus aria-hidden className="h-[15px] w-[15px] shrink-0" />
      Pair with someone
    </button>
  );
}
