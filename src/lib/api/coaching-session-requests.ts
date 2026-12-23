// Interacts with the coaching_session_requests endpoints

import { ResultAsync } from "neverthrow";
import { siteConfig } from "@/site.config";
import { EntityApi } from "@/lib/api/entity-api";
import { post } from "@/lib/api/move-requests";
import { USERS_BASEURL } from "@/lib/api/users";
import {
  type CoachingSessionRequest,
  type NewCoachingSessionRequest,
  parseCoachingSessionRequests,
} from "@/types/coaching-session-request";
import { EntityApiError } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import type { Option } from "@/types/option";

const BASE_URL = siteConfig.env.backendServiceURL;

const postTo =
  (action: string) =>
  (requestId: Id, body = {}) =>
    post(`${BASE_URL}/coaching_session_requests/${requestId}/${action}`, body);

export const CoachingSessionRequestApi = {
  /** The user's requests, sent or received, in one organization or in all of them. */
  list: (userId: Id, organizationId: Option<Id>): ResultAsync<CoachingSessionRequest[], EntityApiError> => {
    const url = `${USERS_BASEURL}/${userId}/coaching_session_requests`;
    const params = organizationId.some ? { organization_id: organizationId.val } : {};
    return ResultAsync.fromPromise(
      EntityApi.getFn<unknown[]>(url, { params }).then(parseCoachingSessionRequests),
      (e) => EntityApiError.from("GET", url, e)
    );
  },

  /** Asks for a session, in place of the pending request it names, if any. */
  create: (relationshipId: Id, request: NewCoachingSessionRequest) =>
    post(`${BASE_URL}/coaching_relationships/${relationshipId}/session_requests`, request),

  withdraw: postTo("withdraw"),

  /** Schedules a session at the requested time. */
  accept: postTo("accept"),

  decline: (requestId: Id, note: Option<string>) => postTo("decline")(requestId, note.some ? { note: note.val } : {}),

  /** The requester has read the answer; safe to repeat. */
  markSeen: postTo("seen"),
};
