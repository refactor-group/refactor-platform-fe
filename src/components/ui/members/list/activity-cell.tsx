import type { DateTime } from "ts-luxon";
import { Skeleton } from "@/components/ui/skeleton";
import type { MemberActivityState } from "@/lib/api/organizations/user-activity";
import { memberActivitySummary, type ActivitySummary } from "@/lib/member-activity-copy";
import type { User } from "@/types/user";
import { MemberCell } from "@/components/ui/members/list/member-cell";
import { MemberColumn } from "@/components/ui/members/list/member-columns";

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
    <MemberCell
      column={MEMBER_COLUMN[column]}
      className="min-w-0 items-center whitespace-nowrap text-sm tabular-nums text-ink-2"
    >
      <ActivityValue state={state} column={column} />
    </MemberCell>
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

/** Last active, in words; the cell and the folded line share it. */
export function lastActiveLabel(summary: ActivitySummary): string {
  switch (summary.kind) {
    case "neverLoggedIn":
      return "Never logged in";
    case "notSeen":
      return "No activity yet";
    case "activeNow":
      return "Active now";
    case "lastActive":
      return summary.when;
    default: {
      const _exhaustive: never = summary;
      throw new Error(`Unhandled activity summary: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function LastActive({ summary }: { summary: ActivitySummary }) {
  const label = lastActiveLabel(summary);
  switch (summary.kind) {
    case "neverLoggedIn":
    case "notSeen":
      return <span className="text-muted-foreground">{label}</span>;
    case "activeNow":
      return (
        <span className="flex items-center gap-1.5 font-medium text-positive">
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-positive-solid" />
          {label}
        </span>
      );
    case "lastActive":
      return <span>{label}</span>;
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
