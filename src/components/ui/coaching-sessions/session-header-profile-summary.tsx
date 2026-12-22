"use client";

import { useState } from "react";
import type { DateTime } from "ts-luxon";
import { PersonAvatar } from "@/components/ui/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  type RelationshipActivityState,
  useRelationshipActivity,
} from "@/lib/api/relationship-activity";
import { lastSeenText, localTimeText } from "@/lib/member-activity-copy";
import { participantName } from "@/lib/participants";
import { initialsOf } from "@/lib/people";
import type { Id } from "@/types/general";
import { None, Some, type Option } from "@/types/option";
import type { Participant } from "@/types/participant";
import { SessionHeaderPersonPill } from "./session-header-person-pill";
import { SessionHeaderProfileRow } from "./session-header-profile-row";

interface SessionHeaderProfileSummaryProps {
  participant: Participant;
  present: boolean;
  now: DateTime;
  /** The viewer's display zone, for Last seen. */
  zone: string;
  organizationId: Id;
  relationshipId: Id;
}

type LastSeen = { kind: "hidden" } | { kind: "shown"; text: Option<string> };

function lastSeen(
  participant: Participant,
  here: boolean,
  activity: RelationshipActivityState,
  now: DateTime
): LastSeen {
  if (!participant.is_member) return { kind: "hidden" };
  if (here) return { kind: "shown", text: Some(lastSeenText({ here, lastActiveAt: None, now })) };
  switch (activity.kind) {
    case "loading":
      return { kind: "shown", text: None };
    case "loaded": {
      if (activity.activity.user_id !== participant.id) return { kind: "hidden" };
      const lastActiveAt = activity.activity.last_active_at;
      return { kind: "shown", text: Some(lastSeenText({ here, lastActiveAt, now })) };
    }
    case "failed":
      return { kind: "hidden" };
    default: {
      const _exhaustive: never = activity;
      throw new Error(`Unhandled activity state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** The person pill, and the summary it opens: who they are, when they were last seen, their time. */
export function SessionHeaderProfileSummary({
  participant,
  present,
  now,
  zone,
  organizationId,
  relationshipId,
}: SessionHeaderProfileSummaryProps) {
  const [open, setOpen] = useState(false);
  const activity = useRelationshipActivity(organizationId, relationshipId, open);
  const name = participantName(participant);
  const seen = lastSeen(participant, present, activity, now.setZone(zone));
  const theirZone = participant.timezone;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <SessionHeaderPersonPill participant={participant} present={present} />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="w-[300px] p-4" aria-label={name}>
        <div className="flex items-center gap-3">
          <PersonAvatar
            userId={participant.id}
            initials={initialsOf(participant.first_name, participant.last_name)}
            size={40}
          />
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium text-foreground">{name}</span>
            <span className="truncate text-label text-muted-foreground">{participant.email}</span>
          </div>
        </div>
        <div className="my-3 h-px bg-hairline" />
        {seen.kind === "shown" && <SessionHeaderProfileRow label="Last seen" value={seen.text} />}
        {theirZone.some && (
          <SessionHeaderProfileRow label="Local time" value={Some(localTimeText(theirZone.val, now))} />
        )}
      </PopoverContent>
    </Popover>
  );
}
