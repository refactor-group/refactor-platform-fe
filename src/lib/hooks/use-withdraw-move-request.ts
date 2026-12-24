"use client";

import { MoveRequestApi } from "@/lib/api/move-requests";
import { useCurrentCoachingSession } from "@/lib/hooks/use-current-coaching-session";
import { useSendMoveRequest } from "@/lib/hooks/use-send-move-request";
import { type Withdrawal, withdrawalBy } from "@/lib/hooks/use-send-request";
import { noName } from "@/types/membership";
import type { MoveRequest } from "@/types/move-request";

export function useWithdrawMoveRequest(request: MoveRequest): Withdrawal {
  const { refresh } = useCurrentCoachingSession();
  const sender = useSendMoveRequest({ nameOf: noName, refresh });
  return withdrawalBy(sender, () => MoveRequestApi.withdraw(request.coaching_session_id, request.id));
}
