"use client";

import { useRef, useState } from "react";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { useCurrentCoachingSession } from "@/lib/hooks/use-current-coaching-session";
import { withdrawFailedMessage } from "@/lib/move-request";
import { toast } from "@/lib/toast";
import { type MoveRequest, MoveRequestFailure, moveRequestFailureOf } from "@/types/move-request";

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
    const reason = moveRequestFailureOf(result.error);
    console.error("Failed to withdraw a move request:", reason);
    toast.error(withdrawFailedMessage(reason));
    if (reason === MoveRequestFailure.NotPending) await refresh();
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
