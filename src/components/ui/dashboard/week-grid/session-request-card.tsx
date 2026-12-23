"use client";

import { useId, useRef, useState } from "react";
import { cn } from "@/components/lib/utils";
import { OwnRequestPopoverButton, OwnRequestPopoverContent } from "@/components/ui/coaching-sessions/own-request-popover";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { coachingSessionRequestText } from "@/lib/coaching-session-request";
import { useRefocusOnUnmount } from "@/lib/hooks/use-refocus-on-unmount";
import type { ChangeRequest } from "@/lib/hooks/use-request-session";
import { useWithdrawCoachingSessionRequest } from "@/lib/hooks/use-withdraw-coaching-session-request";
import { participantName } from "@/lib/participants";
import { durationText } from "@/lib/scheduling-copy";
import { timeOfDay } from "@/lib/session-window";
import type { RequestCard } from "@/lib/week-grid/week-item";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import { type Option, None } from "@/types/option";
import { cardShape, SessionCardLayout } from "./session-card";

export interface SessionRequestCardHandlers {
  /** None when that coach can't be asked any more. */
  changeFor: (request: CoachingSessionRequest) => Option<ChangeRequest>;
  /** A change is being sent. */
  sending: boolean;
  /** Moves focus once the card is gone. Must be stable. */
  refocus: () => void;
}

interface SessionRequestCardProps extends SessionRequestCardHandlers {
  card: RequestCard;
  layout?: SessionCardLayout;
}

/** The viewer's own request, waiting for an answer: a button that opens it. */
export function SessionRequestCard({
  card,
  layout = SessionCardLayout.Grid,
  changeFor,
  sending,
  refocus,
}: SessionRequestCardProps) {
  const { shown, start, dimmed } = card;
  const { request, other } = shown;
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const filteredOutId = useId();
  const { withdrawing, withdraw } = useWithdrawCoachingSessionRequest(shown);
  useRefocusOnUnmount(trigger, refocus);
  const change = changeFor(request);
  const busy = withdrawing || sending;
  const time = timeOfDay(start);
  const length = durationText(request.duration_minutes);
  const name = participantName(other);
  const returnFocus = () => (trigger.current ? trigger.current.focus() : refocus());

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        ref={trigger}
        aria-label={`${time}, ${length}, ${name}, session request, waiting for an answer`}
        aria-describedby={dimmed ? filteredOutId : undefined}
        className={cn(
          cardShape(layout),
          // A pixel less padding than a session card, for the border.
          "w-full border border-dashed border-brand-border bg-card p-2.5 text-left",
          dimmed && "opacity-[.28]"
        )}
      >
        <span className="flex flex-wrap gap-x-1 text-xs tabular-nums text-muted-foreground">
          <span>{time}</span> <span className="whitespace-nowrap">· {length}</span>
        </span>
        <span className="max-w-full truncate text-[13px] font-semibold text-foreground">{name}</span>
        <span className="flex flex-col gap-0.5">
          <span className="text-tiny font-medium text-brand">Session request</span>
          <span className="text-tiny text-muted-foreground">Waiting for {other.first_name}</span>
        </span>
      </PopoverTrigger>
      {dimmed && (
        <span id={filteredOutId} hidden>
          Filtered out.
        </span>
      )}
      <OwnRequestPopoverContent
        label="Your session request"
        text={coachingSessionRequestText(shown, start.zoneName, None)}
        note={request.note}
        trigger={trigger}
        refocus={refocus}
      >
        <OwnRequestPopoverButton
          variant="tertiary"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            withdraw();
          }}
        >
          Withdraw
        </OwnRequestPopoverButton>
        {change.some && (
          <OwnRequestPopoverButton
            disabled={busy}
            onClick={() => {
              setOpen(false);
              change.val(returnFocus);
            }}
          >
            Change…
          </OwnRequestPopoverButton>
        )}
      </OwnRequestPopoverContent>
    </Popover>
  );
}
