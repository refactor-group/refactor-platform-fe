// Interacts with the coaching_sessions/{sessionId}/move_requests endpoints

import { ResultAsync } from "neverthrow";
import { coachingSessionKey } from "@/lib/api/coaching-sessions";
import { EntityApi } from "@/lib/api/entity-api";
import { EntityApiError } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import type { NewMoveRequest } from "@/types/move-request";
import type { Option } from "@/types/option";

const moveRequestsUrl = (sessionId: Id) => `${coachingSessionKey(sessionId)}/move_requests`;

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
};
