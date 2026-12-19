import type { DateTime } from "ts-luxon";
import { cn } from "@/components/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import type { MemberActivityState } from "@/lib/api/organizations/user-activity";
import { memberActivitySummary, type ActivitySummary } from "@/lib/member-activity-copy";
import type { User } from "@/types/user";
import { columnVisibility, MemberColumn } from "@/components/ui/members/list/member-columns";

export type ActivityCellState =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "loaded"; summary: ActivitySummary };

export function activityCellState(activity: MemberActivityState, user: User, now: DateTime): ActivityCellState {
  switch (activity.kind) {
    case "loading":
      return { kind: "loading" };
    case "failed":
      return { kind: "failed" };
    case "loaded":
      return { kind: "loaded", summary: memberActivitySummary(user, activity.byUser, now) };
    default: {
      const _exhaustive: never = activity;
      throw new Error(`Unhandled activity state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

export enum ActivityColumn {
  LastActive = "last-active",
  LastLogin = "last-login",
}

const MEMBER_COLUMN: Record<ActivityColumn, MemberColumn> = {
  [ActivityColumn.LastActive]: MemberColumn.LastActive,
  [ActivityColumn.LastLogin]: MemberColumn.LastLogin,
};

interface ActivityCellProps {
  state: ActivityCellState;
  column: ActivityColumn;
}

/** One cell renders both activity columns, so their states never drift apart. */
export function ActivityCell({ state, column }: ActivityCellProps) {
  return (
    <div
      role="cell"
      className={cn(
        columnVisibility(MEMBER_COLUMN[column]),
        "min-w-0 items-center whitespace-nowrap text-sm tabular-nums text-ink-2"
      )}
    >
      <ActivityValue state={state} column={column} />
    </div>
  );
}

function ActivityValue({ state, column }: ActivityCellProps) {
  switch (state.kind) {
    case "loading":
      return <Skeleton className="h-3 w-16 rounded-full" />;
    case "failed":
      return (
        <span aria-label="Not available" className="text-faint">
          –
        </span>
      );
    case "loaded":
      return column === ActivityColumn.LastActive ? (
        <LastActive summary={state.summary} />
      ) : (
        <LastLogin summary={state.summary} />
      );
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled activity cell state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function LastActive({ summary }: { summary: ActivitySummary }) {
  switch (summary.kind) {
    case "neverLoggedIn":
      return <span className="text-muted-foreground">Never logged in</span>;
    case "notSeen":
      return <span className="text-muted-foreground">No activity yet</span>;
    case "activeNow":
      return (
        <span className="flex items-center gap-1.5 font-medium text-positive">
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-positive-solid" />
          Active now
        </span>
      );
    case "lastActive":
      return <span>{summary.when}</span>;
    default: {
      const _exhaustive: never = summary;
      throw new Error(`Unhandled activity summary: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function LastLogin({ summary }: { summary: ActivitySummary }) {
  switch (summary.kind) {
    case "neverLoggedIn":
      return null;
    case "notSeen":
    case "activeNow":
    case "lastActive":
      return summary.lastLogin.some ? <span>{summary.lastLogin.val}</span> : null;
    default: {
      const _exhaustive: never = summary;
      throw new Error(`Unhandled activity summary: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
