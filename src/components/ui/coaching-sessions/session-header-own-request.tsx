"use client";

import { useRef } from "react";
import { useKeepHeaderFocus } from "@/lib/hooks/use-keep-header-focus";
import { useWithdrawMoveRequest } from "@/lib/hooks/use-withdraw-move-request";
import { sessionStartIn } from "@/lib/session-window";
import type { MoveRequest } from "@/types/move-request";
import { SessionHeaderMoveRequest } from "./session-header-move-request";

/** The viewer's own open request, with Withdraw. */
export function SessionHeaderOwnRequest({ request, zone }: { request: MoveRequest; zone: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const { withdrawing, withdraw } = useWithdrawMoveRequest(request);
  const holdFocus = useKeepHeaderFocus(button, withdrawing);
  const onWithdraw = () => {
    holdFocus();
    withdraw();
  };
  return (
    <SessionHeaderMoveRequest
      ref={button}
      viewer={{ kind: "requester", withdrawing, onWithdraw }}
      requestedStart={sessionStartIn(request.requested_start, zone)}
      zone={zone}
    />
  );
}
