"use client";

import { type ReactNode, useState } from "react";
import type { DateTime } from "ts-luxon";
import { PersonAvatar } from "@/components/ui/avatar";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SheetTitle } from "@/components/ui/sheet";
import {
  type RelationshipActivityState,
  useRelationshipActivity,
} from "@/lib/api/relationship-activity";
import { MODAL_DESKTOP_QUERY } from "@/lib/breakpoints";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { lastSeenText, localTimeText } from "@/lib/member-activity-copy";
import { participantName } from "@/lib/participants";
import { initialsOf } from "@/lib/people";
import type { Id } from "@/types/general";
import { None, Some, unwrapOr, type Option } from "@/types/option";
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
  const desktop = unwrapOr(useMediaQuery(MODAL_DESKTOP_QUERY), false);
  const activity = useRelationshipActivity(organizationId, relationshipId, open);
  const name = participantName(participant);
  const body = (title: ReactNode) => (
    <ProfileSummaryBody
      participant={participant}
      title={title}
      seen={lastSeen(participant, present, activity, now.setZone(zone))}
      now={now}
    />
  );
  const pill = <SessionHeaderPersonPill participant={participant} present={present} />;

  if (!desktop) {
    return (
      <BottomSheet open={open} onClose={() => setOpen(false)} trigger={Some({ element: pill, onOpen: () => setOpen(true) })}>
        <div className="px-5 pb-6 pt-4">{body(<SheetTitle className={NAME}>{name}</SheetTitle>)}</div>
      </BottomSheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{pill}</PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="w-[300px] p-4" aria-label={name}>
        {body(<span className={NAME}>{name}</span>)}
      </PopoverContent>
    </Popover>
  );
}

const NAME = "truncate text-sm font-medium text-foreground";

interface ProfileSummaryBodyProps {
  participant: Participant;
  /** The name line: a plain span in the popover, the sheet's title in the sheet. */
  title: ReactNode;
  seen: LastSeen;
  now: DateTime;
}

function ProfileSummaryBody({ participant, title, seen, now }: ProfileSummaryBodyProps) {
  const theirZone = participant.timezone;
  return (
    <>
      <div className="flex items-center gap-3">
        <PersonAvatar
          userId={participant.id}
          initials={initialsOf(participant.first_name, participant.last_name)}
          size={40}
        />
        <div className="flex min-w-0 flex-col">
          {title}
          <span className="truncate text-label text-muted-foreground">{participant.email}</span>
        </div>
      </div>
      <div className="my-3 h-px bg-hairline" />
      {seen.kind === "shown" && <SessionHeaderProfileRow label="Last seen" value={seen.text} />}
      {theirZone.some && (
        <SessionHeaderProfileRow label="Local time" value={Some(localTimeText(theirZone.val, now))} />
      )}
    </>
  );
}
