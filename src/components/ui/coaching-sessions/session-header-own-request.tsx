"use client";

import { useState } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/components/lib/utils";
import { useSessionHeaderControls } from "@/lib/contexts/session-header-controls-context";
import { useMarkRequestSeen } from "@/lib/hooks/use-mark-request-seen";
import { useRequestMessage } from "@/lib/hooks/use-request-message";
import { useWithdrawMoveRequest } from "@/lib/hooks/use-withdraw-move-request";
import { type HeaderRequest, headerRequestKey, headerRequestText } from "@/lib/move-request";
import { type Option, None, Some } from "@/types/option";
import { MoveRequestNote } from "./move-request-note";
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
    request: waiting ? None : Some(current),
    zone,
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
      <PopoverContent
        align="start"
        sideOffset={8}
        collisionPadding={16}
        aria-label="Your request for a new time"
        className="flex max-h-[var(--radix-popover-content-available-height)] flex-col gap-3 overflow-y-auto text-sm"
        onCloseAutoFocus={(event) => {
          if (mark.current) return;
          event.preventDefault();
          focusMark();
        }}
      >
        <p className="tabular-nums [overflow-wrap:anywhere]">{headerRequestText(current, zone)}</p>
        {request.answer_note.some && <MoveRequestNote note={request.answer_note.val} />}
        {/* A bare text button on its own lines up with the text above. */}
        <div className={cn("flex flex-wrap gap-2", !asksAgain && "-ml-3.5")}>
          {asksAgain && (
            <PopoverButton variant="secondary" onClick={closeThen(() => requestNewTime.current())}>
              {waiting ? "Change…" : "Request another time…"}
            </PopoverButton>
          )}
          {waiting ? (
            <PopoverButton disabled={withdrawing} onClick={closeThen(withdraw)}>
              Withdraw
            </PopoverButton>
          ) : (
            <PopoverButton
              onClick={closeThen(() => {
                closeMessage();
                markSeen(request);
              })}
            >
              OK
            </PopoverButton>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function PopoverButton(props: ButtonProps) {
  return <Button variant="tertiary" size="sm" className="min-h-11 modal:min-h-9" {...props} />;
}
