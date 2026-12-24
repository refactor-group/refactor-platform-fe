"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { PersonAvatar } from "@/components/ui/avatar";
import { NEW_TAB_LINK_PROPS, NewTabMark } from "@/components/ui/new-tab-mark";
import type { SummaryModel } from "@/lib/new-session-dialog-model";
import type { MeetingLink } from "@/lib/scheduling";
import { createsLine, meetingLine, noMeetingLead } from "@/lib/scheduling-copy";

export function ScheduleSummary({ userId, initials, firstName, count, detail, meeting }: SummaryModel) {
  return (
    <div>
      <p className="sr-only text-xs font-medium text-muted-foreground modal:not-sr-only">Scheduling will create</p>
      <div className="flex modal:mt-2.5 items-center gap-3">
        <PersonAvatar userId={userId} initials={initials} size={36} />
        <div className="min-w-0">
          <p className="line-clamp-2 break-words text-item font-medium tabular-nums">{createsLine(count, firstName)}</p>
          {detail.some && <p className="text-xs tabular-nums text-muted-foreground modal:hidden">{detail.val}</p>}
          <MeetingNote meeting={meeting} />
        </div>
      </div>
    </div>
  );
}

function MeetingNote({ meeting }: { meeting: MeetingLink }) {
  switch (meeting.kind) {
    case "unknown":
      return null;
    case "included":
      return <p className="truncate text-xs text-muted-foreground">{meetingLine(meeting.provider)}</p>;
    case "missing":
      return <NoMeetingLink />;
    default: {
      const _exhaustive: never = meeting;
      throw new Error(`Unhandled meeting link: ${_exhaustive}`);
    }
  }
}

// A new tab keeps the half-filled dialog; the connection refetches on return.
function NoMeetingLink() {
  return (
    <p className="mt-0.5 flex gap-1 text-xs text-warning-text">
      <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        {noMeetingLead()}{" "}
        <Link
          href="/settings/integrations"
          {...NEW_TAB_LINK_PROPS}
          className="inline-flex items-center gap-0.5 font-medium underline underline-offset-2 hover:text-foreground"
        >
          Settings
          <NewTabMark />
        </Link>
        .
      </span>
    </p>
  );
}
