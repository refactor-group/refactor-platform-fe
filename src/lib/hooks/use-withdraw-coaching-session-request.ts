"use client";

import { CoachingSessionRequestApi } from "@/lib/api/coaching-session-requests";
import type { ShownCoachingSessionRequest } from "@/lib/coaching-session-request";
import { useSendCoachingSessionRequest } from "@/lib/hooks/use-send-coaching-session-request";
import { type Withdrawal, withdrawalBy } from "@/lib/hooks/use-send-request";
import { useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { participantName } from "@/lib/participants";
import { Some } from "@/types/option";

export function useWithdrawCoachingSessionRequest({ request, other }: ShownCoachingSessionRequest): Withdrawal {
  const sender = useSendCoachingSessionRequest({
    nameOf: () => Some(participantName(other)),
    refresh: useRefreshCoachingSessions(),
  });
  return withdrawalBy(sender, () => CoachingSessionRequestApi.withdraw(request.id));
}
