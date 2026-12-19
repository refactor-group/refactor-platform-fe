import type { ActivitySummary } from "@/lib/member-activity-copy";
import { None, type Option } from "@/types/option";

interface MemberActivityLineProps {
  summary: ActivitySummary;
}

export function MemberActivityLine({ summary }: MemberActivityLineProps) {
  const lastLogin = lastLoginOf(summary);
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-sm tabular-nums text-muted-foreground">
      <ActivityLead summary={summary} />
      {lastLogin.some && (
        <span className="whitespace-nowrap">
          <span aria-hidden>· </span>
          <span>{`Last login ${lastLogin.val}`}</span>
        </span>
      )}
    </p>
  );
}

function lastLoginOf(summary: ActivitySummary): Option<string> {
  switch (summary.kind) {
    case "neverLoggedIn":
      return None;
    case "notSeen":
    case "activeNow":
    case "lastActive":
      return summary.lastLogin;
    default: {
      const _exhaustive: never = summary;
      throw new Error(`Unhandled activity summary: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function ActivityLead({ summary }: MemberActivityLineProps) {
  switch (summary.kind) {
    case "neverLoggedIn":
      return <span>Never logged in</span>;
    case "notSeen":
      return <span>No activity yet</span>;
    case "activeNow":
      return (
        <span className="flex items-center gap-1.5 text-positive">
          <span aria-hidden className="h-2 w-2 rounded-full bg-positive-solid" />
          Active now
        </span>
      );
    case "lastActive":
      return <span>{`Last active ${summary.when}`}</span>;
    default: {
      const _exhaustive: never = summary;
      throw new Error(`Unhandled activity summary: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
