"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { useSessionHeaderMenuRef } from "@/lib/contexts/session-header-menu-context";
import { useWithdrawMoveRequest } from "@/lib/hooks/use-withdraw-move-request";
import { sessionStartIn } from "@/lib/session-window";
import type { MoveRequest } from "@/types/move-request";
import { SessionHeaderMoveRequest } from "./session-header-move-request";

const nothingFocused = () => document.activeElement === null || document.activeElement === document.body;

const focus = (ref: RefObject<HTMLButtonElement | null>) => ref.current?.focus();

/** Disabling or removing the focused button drops focus to the page; this puts it back, or on ⋯ once it's gone. */
function useKeepFocus(button: RefObject<HTMLButtonElement | null>, busy: boolean): () => void {
  const menu = useSessionHeaderMenuRef();
  const held = useRef(false);

  useEffect(() => {
    if (busy || !held.current) return;
    held.current = false;
    if (nothingFocused()) focus(button);
  }, [busy, button]);

  useLayoutEffect(() => {
    const removed = button.current;
    return () => {
      const lost = document.activeElement === removed || (held.current && nothingFocused());
      if (lost) focus(menu);
    };
  }, [button, menu]);

  return () => {
    held.current = document.activeElement === button.current;
  };
}

/** The viewer's own open request, with Withdraw. */
export function SessionHeaderOwnRequest({ request, zone }: { request: MoveRequest; zone: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const { withdrawing, withdraw } = useWithdrawMoveRequest(request);
  const holdFocus = useKeepFocus(button, withdrawing);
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
