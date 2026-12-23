"use client";

import { useState } from "react";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { useSessionHeaderControls } from "@/lib/contexts/session-header-controls-context";
import { useMarkRequestSeen } from "@/lib/hooks/use-mark-request-seen";
import { useRequestMessage } from "@/lib/hooks/use-request-message";
import { useWithdrawMoveRequest } from "@/lib/hooks/use-withdraw-move-request";
import { type HeaderRequest, headerRequestKey, headerRequestMessage, headerRequestText } from "@/lib/move-request";
import { type Option, None, Some } from "@/types/option";
import { OwnRequestPopoverButton, OwnRequestPopoverContent } from "./own-request-popover";
import { SessionHeaderRequestMark } from "./session-header-request-mark";

interface SessionHeaderOwnRequestProps {
  current: HeaderRequest;
  zone: string;
  /** Whether the viewer may still ask for a new time. */
  canRequest: boolean;
}

/** The viewer's own request or its answer: a mark that opens it, and a message once it's answered. */
export function SessionHeaderOwnRequest({ current, zone, canRequest }: SessionHeaderOwnRequestProps) {
  const { kind, request } = current;
  const { mark, requestNewTime, focusMark } = useSessionHeaderControls();
  const { withdrawing, withdraw } = useWithdrawMoveRequest(request);
  const markSeen = useMarkRequestSeen();
  const waiting = kind === "waiting";
  const asksAgain = canRequest && kind !== "accepted";
  const closeMessage = useRequestMessage({
    message: waiting ? None : Some(headerRequestMessage(current, zone)),
    action: { label: "OK", onClick: () => markSeen(request) },
  });
  // Held by key, so it closes when what it shows changes.
  const [openKey, setOpenKey] = useState<Option<string>>(None);
  const key = headerRequestKey(current);
  const closeThen = (action: () => void) => () => {
    setOpenKey(None);
    action();
  };

  return (
    <Popover open={openKey.some && openKey.val === key} onOpenChange={(open) => setOpenKey(open ? Some(key) : None)}>
      <PopoverTrigger asChild ref={mark}>
        <SessionHeaderRequestMark kind={kind} />
      </PopoverTrigger>
      <OwnRequestPopoverContent
        label="Your request for a new time"
        text={headerRequestText(current, zone)}
        note={request.answer_note}
        trigger={mark}
        refocus={focusMark}
      >
        {waiting && (
          <OwnRequestPopoverButton variant="tertiary" disabled={withdrawing} onClick={closeThen(withdraw)}>
            Withdraw
          </OwnRequestPopoverButton>
        )}
        {asksAgain && (
          <OwnRequestPopoverButton
            variant={waiting ? "secondary" : "tertiary"}
            onClick={closeThen(() => requestNewTime.current())}
          >
            {waiting ? "Change…" : "Request another time…"}
          </OwnRequestPopoverButton>
        )}
        {!waiting && (
          <OwnRequestPopoverButton
            onClick={closeThen(() => {
              closeMessage();
              markSeen(request);
            })}
          >
            OK
          </OwnRequestPopoverButton>
        )}
      </OwnRequestPopoverContent>
    </Popover>
  );
}
