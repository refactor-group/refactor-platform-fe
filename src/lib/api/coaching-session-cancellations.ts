// Interacts with the coaching_session_cancellations endpoints

import { ResultAsync } from "neverthrow";
import { siteConfig } from "@/site.config";
import { EntityApi } from "@/lib/api/entity-api";
import { USERS_BASEURL } from "@/lib/api/users";
import type { CoachingSessionCancellation } from "@/types/coaching-session-cancellation";
import { EntityApiError } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import type { Option } from "@/types/option";

const CANCELLATIONS_PATH = "/coaching_session_cancellations";
const CANCELLATIONS_BASEURL = `${siteConfig.env.backendServiceURL}${CANCELLATIONS_PATH}`;
const listUrl = (userId: Id) => `${USERS_BASEURL}/${userId}${CANCELLATIONS_PATH}`;

/** Matches the SWR key of any cached list of cancellations. */
export const isCancellationListKey = (key: unknown): boolean =>
  Array.isArray(key) && String(key[0]).endsWith(CANCELLATIONS_PATH);

export const CoachingSessionCancellationApi = {
  /** The ones the user hasn't seen, oldest first. */
  list: (userId: Id, organizationId: Id): ResultAsync<CoachingSessionCancellation[], EntityApiError> => {
    const url = listUrl(userId);
    return ResultAsync.fromPromise(
      EntityApi.listFn<CoachingSessionCancellation>(url, { params: { organization_id: organizationId } }),
      (e) => EntityApiError.from("GET", url, e)
    );
  },

  /** Safe to repeat. */
  markSeen: (cancellationId: Id) => EntityApi.postFn(`${CANCELLATIONS_BASEURL}/${cancellationId}/seen`, {}),
};

/** What others canceled of the user's sessions in one organization. None makes no request. */
export function useCoachingSessionCancellationList(userId: Id, organizationId: Option<Id>) {
  const { entities } = EntityApi.useEntityList<CoachingSessionCancellation>(
    listUrl(userId),
    // SWR wants a rejecting promise; unwrap the Result at this boundary.
    async () => {
      if (organizationId.none) return [];
      const result = await CoachingSessionCancellationApi.list(userId, organizationId.val);
      if (result.isErr()) throw result.error;
      return result.value;
    },
    organizationId.some ? { organization_id: organizationId.val } : null
  );
  return { cancellations: entities };
}
