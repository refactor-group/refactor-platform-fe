import { PersonAvatar } from "@/components/ui/avatar";
import { participantName } from "@/lib/participants";
import { initialsOf } from "@/lib/people";
import type { Participant } from "@/types/participant";

interface SessionHeaderPersonPillProps {
  participant: Participant;
  /** They have this session page open. */
  present: boolean;
}

export function SessionHeaderPersonPill({ participant, present }: SessionHeaderPersonPillProps) {
  return (
    <span className="inline-flex h-7 min-w-0 items-center gap-1.5 rounded-full bg-fill pl-1 pr-2.5">
      <span className="relative shrink-0">
        <PersonAvatar
          userId={participant.id}
          initials={initialsOf(participant.first_name, participant.last_name)}
          size={20}
        />
        {present && (
          <span
            aria-hidden="true"
            data-presence-dot
            className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-positive ring-2 ring-background"
          />
        )}
      </span>
      <span className="truncate text-item font-medium text-foreground">
        {participantName(participant)}
        {present && <span className="sr-only">, here now</span>}
      </span>
    </span>
  );
}
