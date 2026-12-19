import { Fragment, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { lastActiveLabel, type ActivityCellState } from "@/components/ui/members/list/activity-cell";
import type { Option } from "@/types/option";

/** A row's columns folded into one line: lead, then last active, then an optional trail. */
export interface FoldedLineContent {
  lead: string;
  activity: ActivityCellState;
  trail: Option<string>;
}

/** Below md, the line under a name that stands in for the hidden columns. */
export function FoldedLine({ lead, activity, trail }: FoldedLineContent) {
  const parts: { key: string; node: ReactNode }[] = [
    { key: "lead", node: lead },
    ...foldedActivity(activity),
    ...(trail.some ? [{ key: "trail", node: trail.val }] : []),
  ];
  return (
    <div data-folded-line className="mt-0.5 text-xs tabular-nums text-muted-foreground max-md:line-clamp-2 md:hidden">
      {parts.map(({ key, node }, index) => (
        <Fragment key={key}>
          {index > 0 && " · "}
          {node}
        </Fragment>
      ))}
    </div>
  );
}

/** Follows the activity cell: a skeleton bar while loading, nothing when failed. */
function foldedActivity(activity: ActivityCellState): { key: string; node: ReactNode }[] {
  switch (activity.kind) {
    case "loading":
      return [{ key: "activity", node: <Skeleton className="inline-block h-2.5 w-14 rounded-full align-middle" /> }];
    case "failed":
      return [];
    case "loaded": {
      const label = lastActiveLabel(activity.summary);
      return [
        {
          key: "activity",
          node: activity.summary.kind === "activeNow" ? <span className="font-medium text-positive">{label}</span> : label,
        },
      ];
    }
    default: {
      const _exhaustive: never = activity;
      throw new Error(`Unhandled activity cell state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
