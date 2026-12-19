import type { ActivitySummary } from "@/lib/member-activity-copy";

interface MemberActivityLineProps {
  summary: ActivitySummary;
}

export function MemberActivityLine({ summary }: MemberActivityLineProps) {
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-sm tabular-nums text-muted-foreground">
      <ActivityLead summary={summary} />
      {(summary.kind === "activeNow" || summary.kind === "lastActive") && summary.lastLogin.some && (
        <span className="whitespace-nowrap">
          <span aria-hidden>· </span>
          <span>{summary.lastLogin.val}</span>
        </span>
      )}
    </p>
  );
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
      return <span>{summary.when}</span>;
    default: {
      const _exhaustive: never = summary;
      throw new Error(`Unhandled activity summary: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
