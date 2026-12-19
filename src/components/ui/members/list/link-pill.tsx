import { ArrowLeftRight } from "lucide-react";
import { cn } from "@/components/lib/utils";
import { Pill } from "@/components/ui/pill";
import { linkLabel } from "@/lib/members-list/copy";
import { LinkKind } from "@/lib/members-list/people";

function pillStyle(link: LinkKind): string {
  switch (link) {
    case LinkKind.Coaching:
      return "bg-fill text-ink-2";
    case LinkKind.Colleague:
      return "gap-[5px] border border-border bg-card text-ink-2";
    default: {
      const _exhaustive: never = link;
      throw new Error(`Unhandled link kind: ${_exhaustive}`);
    }
  }
}

/** How a child row relates to the person above it. */
export function LinkPill({ link }: { link: LinkKind }) {
  return (
    <Pill className={cn("shrink-0", pillStyle(link))}>
      {link === LinkKind.Colleague && <ArrowLeftRight aria-hidden className="h-3 w-3 shrink-0" />}
      {linkLabel(link)}
    </Pill>
  );
}
