"use client";

import { MoveRequestApi } from "@/lib/api/move-requests";
import { useCurrentCoachingSession } from "@/lib/hooks/use-current-coaching-session";
import { useSendMoveRequest } from "@/lib/hooks/use-send-move-request";
import { MoveRequestAction } from "@/lib/move-request";
import { toast } from "@/lib/toast";
import { noName } from "@/types/membership";
import type { MoveRequest } from "@/types/move-request";

export function useWithdrawMoveRequest(request: MoveRequest): { withdrawing: boolean; withdraw: () => void } {
  const { refresh } = useCurrentCoachingSession();
  const { sending, send } = useSendMoveRequest({ nameOf: noName, refresh });
  const withdraw = () =>
    send(
      MoveRequestAction.Withdraw,
      () => MoveRequestApi.withdraw(request.coaching_session_id, request.id),
      () => toast.success("Request withdrawn")
    );
  return { withdrawing: sending.some, withdraw };
}
