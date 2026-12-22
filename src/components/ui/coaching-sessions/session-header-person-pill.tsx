import type { ComponentPropsWithRef } from "react";
import { cn } from "@/components/lib/utils";
import { PersonAvatar } from "@/components/ui/avatar";
import { participantName } from "@/lib/participants";
import { initialsOf } from "@/lib/people";
import type { Participant } from "@/types/participant";

interface SessionHeaderPersonPillProps extends ComponentPropsWithRef<"button"> {
  participant: Participant;
  /** They have this session page open. */
  present: boolean;
}

/** Opens the profile summary; Radix's trigger passes its props and ref through. */
export function SessionHeaderPersonPill({
  participant,
  present,
  className,
  ...props
}: SessionHeaderPersonPillProps) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className={cn(
        "group inline-flex h-7 min-w-0 items-center gap-1.5 rounded-full bg-fill pl-1 pr-2.5 ring-offset-background transition-colors duration-150 hover:bg-fill-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-[state=open]:bg-brand-tint",
        className
      )}
      {...props}
    >
      <span aria-hidden="true" className="relative shrink-0">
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
      <span className="truncate text-item font-medium text-foreground group-data-[state=open]:text-brand-strong">
        {participantName(participant)}
        {present && <span className="sr-only">, here now</span>}
      </span>
    </button>
  );
}
