"use client";

import { useRef, useState } from "react";
import { OwnRequestPopoverButton, OwnRequestPopoverContent } from "@/components/ui/coaching-sessions/own-request-popover";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { coachingSessionRequestText } from "@/lib/coaching-session-request";
import { useRefocusOnUnmount } from "@/lib/hooks/use-refocus-on-unmount";
import { useWithdrawCoachingSessionRequest } from "@/lib/hooks/use-withdraw-coaching-session-request";
import { None } from "@/types/option";
import type { SessionRequestCardHandlers } from "./session-request-card";
import { SessionRequestCardButton, type SessionRequestCardLook } from "./session-request-card-button";

type SessionRequestCardOwnProps = SessionRequestCardLook &
  Pick<SessionRequestCardHandlers, "changeFor" | "sending" | "refocus">;

/** The viewer's own request, waiting for an answer: a button that opens it. */
export function SessionRequestCardOwn({ card, layout, changeFor, sending, refocus }: SessionRequestCardOwnProps) {
  const { shown, start } = card;
  const { request, other } = shown;
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const { withdrawing, withdraw } = useWithdrawCoachingSessionRequest(shown);
  useRefocusOnUnmount(trigger, refocus);
  const change = changeFor(request);
  const busy = withdrawing || sending;
  const returnFocus = () => (trigger.current ? trigger.current.focus() : refocus());

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <SessionRequestCardButton ref={trigger} card={card} layout={layout} status="waiting for an answer">
          <span className="text-tiny text-muted-foreground">Waiting for {other.first_name}</span>
        </SessionRequestCardButton>
      </PopoverTrigger>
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
