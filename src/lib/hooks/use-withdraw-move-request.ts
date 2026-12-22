"use client";

import { useRef, useState } from "react";
import { cancelReasonOf } from "@/lib/api/coaching-session-errors";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { useCurrentCoachingSession } from "@/lib/hooks/use-current-coaching-session";
import { withdrawFailedMessage } from "@/lib/move-request";
import { toast } from "@/lib/toast";
import { type MoveRequest, MoveRequestFailure, moveRequestFailureOf } from "@/types/move-request";

/** The session has changed since it was read. */
const OUT_OF_DATE: ReadonlySet<MoveRequestFailure> = new Set([
  MoveRequestFailure.NotPending,
  MoveRequestFailure.SessionStarted,
]);

export function useWithdrawMoveRequest(request: MoveRequest): { withdrawing: boolean; withdraw: () => void } {
  const { refresh } = useCurrentCoachingSession();
  const [withdrawing, setWithdrawing] = useState(false);
  const inFlight = useRef(false);

  const send = async () => {
    const result = await MoveRequestApi.withdraw(request.coaching_session_id, request.id);
    if (result.isOk()) {
      toast.success("Request withdrawn");
      await refresh();
      return;
    }
    // The refetch answers 410 too, and the page's own banner explains it.
    if (cancelReasonOf(result.error).some) {
      await refresh();
      return;
    }
    const reason = moveRequestFailureOf(result.error);
    console.error("Failed to withdraw a move request:", reason);
    toast.error(withdrawFailedMessage(reason));
    if (OUT_OF_DATE.has(reason)) await refresh();
  };

  const withdraw = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setWithdrawing(true);
    void send().finally(() => {
      inFlight.current = false;
      setWithdrawing(false);
    });
  };

  return { withdrawing, withdraw };
}
