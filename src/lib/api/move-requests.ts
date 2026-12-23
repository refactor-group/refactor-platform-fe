// Interacts with the coaching_sessions/{sessionId}/move_requests and busy_times endpoints

import { errAsync, okAsync, ResultAsync } from "neverthrow";
import { DateTime } from "ts-luxon";
import { coachingSessionKey } from "@/lib/api/coaching-sessions";
import { EntityApi } from "@/lib/api/entity-api";
import { toSessionDate } from "@/lib/session-window";
import { type BusyTimes, type DateWindow, parseBusyTimes } from "@/types/busy-times";
import { EntityApiError } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import type { NewMoveRequest } from "@/types/move-request";
import type { Option } from "@/types/option";

const moveRequestsUrl = (sessionId: Id) => `${coachingSessionKey(sessionId)}/move_requests`;

const busyTimesUrl = (sessionId: Id, { from, to }: DateWindow) =>
  `${coachingSessionKey(sessionId)}/busy_times?${new URLSearchParams({ from: toSessionDate(from), to: toSessionDate(to) })}`;

export function post(url: string, body: object): ResultAsync<void, EntityApiError> {
  return ResultAsync.fromPromise(EntityApi.createFn<object, unknown>(url, body), (e) =>
    EntityApiError.from("POST", url, e)
  ).map(() => undefined);
}

const postTo =
  (action: string) =>
  (sessionId: Id, requestId: Id, body = {}) =>
    post(`${moveRequestsUrl(sessionId)}/${requestId}/${action}`, body);

export const MoveRequestApi = {
  /** Asks to move a session, replacing the caller's pending request if there is one. */
  create: (sessionId: Id, request: NewMoveRequest) => post(moveRequestsUrl(sessionId), request),

  withdraw: postTo("withdraw"),

  /** Moves the session to the requested time. */
  accept: postTo("accept"),

  decline: (sessionId: Id, requestId: Id, note: Option<string>) =>
    postTo("decline")(sessionId, requestId, note.some ? { note: note.val } : {}),

  /** The requester has read the answer; safe to repeat. */
  markSeen: postTo("seen"),

  busyTimes: (sessionId: Id, window: DateWindow): ResultAsync<BusyTimes, EntityApiError> => {
    const url = busyTimesUrl(sessionId, window);
    const failed = (e: unknown) => EntityApiError.from("GET", url, e);
    return ResultAsync.fromPromise(EntityApi.getFn<unknown>(url), failed).andThen((raw) => {
      const times = parseBusyTimes(raw);
      return times.some ? okAsync(times.val) : errAsync(failed(new Error("Unreadable busy times")));
    });
  },
};

export type BusyTimesState = { kind: "loading" } | { kind: "error" } | { kind: "loaded"; times: BusyTimes };

// Never shown: the hook reads `loaded`, not `entity`.
const UNUSED_DEFAULT: BusyTimes = { from: DateTime.fromMillis(0), to: DateTime.fromMillis(0), busy: [] };

/** When the session's scheduler is busy; no request is made without a window. */
export function useBusyTimes(sessionId: Id, window: Option<DateWindow>): BusyTimesState {
  const { loaded, isError } = EntityApi.useEntity<BusyTimes>(
    window.some ? busyTimesUrl(sessionId, window.val) : null,
    // SWR wants a rejecting promise; unwrap the Result at this boundary.
    async () => {
      if (window.none) throw new Error("No busy times window");
      const result = await MoveRequestApi.busyTimes(sessionId, window.val);
      if (result.isErr()) throw result.error;
      return result.value;
    },
    UNUSED_DEFAULT,
    // Sessions with other people send the viewer no events, so each look refetches behind the cached one.
    { revalidateIfStale: true }
  );
  if (loaded.some) return { kind: "loaded", times: loaded.val };
  return isError ? { kind: "error" } : { kind: "loading" };
}
