"use client";

import { useSWRConfig } from "swr";
import { isRequestListKey } from "@/lib/api/coaching-session-requests";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import type { Id } from "@/types/general";

interface ForgetOptions {
  /** Writing a list discards a read already on its way, so this is needed when nothing else reads it again. */
  refetch: boolean;
}

/** Drops a settled request from every cached list, without waiting for a refetch. */
export function useForgetCoachingSessionRequest(): (requestId: Id, options?: ForgetOptions) => void {
  const { mutate } = useSWRConfig();
  return (requestId, { refetch } = { refetch: false }) =>
    void mutate<CoachingSessionRequest[]>(isRequestListKey, (list) => list?.filter((r) => r.id !== requestId), {
      revalidate: refetch,
    });
}
