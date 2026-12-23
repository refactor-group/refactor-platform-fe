"use client";

import { useSWRConfig } from "swr";
import { isRequestListKey } from "@/lib/api/coaching-session-requests";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import type { Id } from "@/types/general";

/** Drops a settled request from every cached list, without waiting for a refetch. */
export function useForgetCoachingSessionRequest(): (requestId: Id) => void {
  const { mutate } = useSWRConfig();
  return (requestId) =>
    void mutate<CoachingSessionRequest[]>(isRequestListKey, (list) => list?.filter((r) => r.id !== requestId), {
      revalidate: false,
    });
}
