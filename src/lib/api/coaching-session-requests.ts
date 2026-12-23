// Interacts with the coaching_session_requests endpoints

import { ResultAsync } from "neverthrow";
import { siteConfig } from "@/site.config";
import { EntityApi } from "@/lib/api/entity-api";
import { USERS_BASEURL } from "@/lib/api/users";
import {
  type CoachingSessionRequest,
  type NewCoachingSessionRequest,
  parseCoachingSessionRequests,
} from "@/types/coaching-session-request";
import { EntityApiError } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import { type Option, Some } from "@/types/option";

const BASE_URL = siteConfig.env.backendServiceURL;

const REQUESTS_PATH = "/coaching_session_requests";
const REQUESTS_BASEURL = `${BASE_URL}${REQUESTS_PATH}`;
const listUrl = (userId: Id) => `${USERS_BASEURL}/${userId}${REQUESTS_PATH}`;

/** Matches the SWR key of any cached list of requests. */
export const isRequestListKey = (key: unknown): boolean => Array.isArray(key) && String(key[0]).endsWith(REQUESTS_PATH);

const postTo =
  (action: string) =>
  (requestId: Id, body = {}) =>
    EntityApi.postFn(`${REQUESTS_BASEURL}/${requestId}/${action}`, body);

export const CoachingSessionRequestApi = {
  /** The user's requests, sent or received, in one organization or in all of them. */
  list: (userId: Id, organizationId: Option<Id>): ResultAsync<CoachingSessionRequest[], EntityApiError> => {
    const url = listUrl(userId);
    const params = organizationId.some ? { organization_id: organizationId.val } : {};
    return ResultAsync.fromPromise(
      EntityApi.getFn<unknown[]>(url, { params }).then(parseCoachingSessionRequests),
      (e) => EntityApiError.from("GET", url, e)
    );
  },

  /** Asks for a session, in place of the pending request it names, if any. */
  create: (request: NewCoachingSessionRequest) => EntityApi.postFn(REQUESTS_BASEURL, request),

  withdraw: postTo("withdraw"),

  /** Schedules a session at the requested time. */
  accept: postTo("accept"),

  decline: (requestId: Id, note: Option<string>) => postTo("decline")(requestId, note.some ? { note: note.val } : {}),

  /** The requester has read the answer; safe to repeat. */
  markSeen: postTo("seen"),
};

interface RequestListScope {
  userId: Id;
  organizationId: Id;
}

/** The user's requests in one organization. None makes no request: an older backend has no such route. */
export function useCoachingSessionRequestList(scope: Option<RequestListScope>) {
  const { entities, isLoading, isError, refresh } = EntityApi.useEntityList<CoachingSessionRequest>(
    scope.some ? listUrl(scope.val.userId) : "",
    // SWR wants a rejecting promise; unwrap the Result at this boundary.
    async () => {
      if (scope.none) return [];
      const result = await CoachingSessionRequestApi.list(scope.val.userId, Some(scope.val.organizationId));
      if (result.isErr()) throw result.error;
      return result.value;
    },
    scope.some ? { organization_id: scope.val.organizationId } : null
  );
  return { requests: entities, isLoading, isError, refresh };
}
