"use client";

import type { ResultAsync } from "neverthrow";
import { useSWRConfig } from "swr";
import { CoachingSessionRequestApi, isRequestListKey } from "@/lib/api/coaching-session-requests";
import { coachingSessionKey } from "@/lib/api/coaching-sessions";
import { MoveRequestApi } from "@/lib/api/move-requests";
import type { CoachingSession } from "@/types/coaching-session";
import { type CoachingSessionRequest, coachingSessionRequestFailureOf } from "@/types/coaching-session-request";
import type { EntityApiError } from "@/types/entity-api-error";
import { type MoveRequest, moveRequestFailureOf } from "@/types/move-request";
import { None } from "@/types/option";

// The error itself holds the note, so only its reason is logged.
function whenSeen(call: ResultAsync<void, EntityApiError>, reasonOf: (error: unknown) => string, forget: () => unknown) {
  void call.match(
    () => void forget(),
    (error) => console.error("Failed to mark an answered request seen:", reasonOf(error))
  );
}

/** Marks an answer seen, and drops it from the cached session, which the next visit shows until its refetch lands. */
export function useMarkRequestSeen(): (request: MoveRequest) => void {
  const { mutate } = useSWRConfig();
  return ({ id, coaching_session_id }) => {
    const forget = (session: CoachingSession | undefined) =>
      session?.move_request.some && session.move_request.val.id === id ? { ...session, move_request: None } : session;
    whenSeen(MoveRequestApi.markSeen(coaching_session_id, id), moveRequestFailureOf, () =>
      mutate<CoachingSession>(coachingSessionKey(coaching_session_id), forget)
    );
  };
}

/** Marks an answer seen, and drops it from every cached list, since no live event follows. */
export function useMarkCoachingSessionRequestSeen(): (request: CoachingSessionRequest) => void {
  const { mutate } = useSWRConfig();
  return ({ id }) =>
    whenSeen(CoachingSessionRequestApi.markSeen(id), coachingSessionRequestFailureOf, () =>
      mutate<CoachingSessionRequest[]>(isRequestListKey, (list) => list?.filter((r) => r.id !== id), { revalidate: false })
    );
}
