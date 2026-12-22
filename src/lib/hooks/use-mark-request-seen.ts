"use client";

import { useSWRConfig } from "swr";
import { coachingSessionKey } from "@/lib/api/coaching-sessions";
import { MoveRequestApi } from "@/lib/api/move-requests";
import type { CoachingSession } from "@/types/coaching-session";
import { type MoveRequest, moveRequestFailureOf } from "@/types/move-request";
import { None } from "@/types/option";

/** Marks an answer seen, and drops it from the cached session, which the next visit shows until its refetch lands. */
export function useMarkRequestSeen(): (request: MoveRequest) => void {
  const { mutate } = useSWRConfig();
  return ({ id, coaching_session_id }) => {
    const forget = (session: CoachingSession | undefined) =>
      session?.move_request.some && session.move_request.val.id === id ? { ...session, move_request: None } : session;
    void MoveRequestApi.markSeen(coaching_session_id, id).match(
      () => void mutate<CoachingSession>(coachingSessionKey(coaching_session_id), forget, { revalidate: false }),
      (error) => console.error("Failed to mark an answered request seen:", moveRequestFailureOf(error))
    );
  };
}
