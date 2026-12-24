// Interacts with the coaching_session_cancellations endpoints

import { siteConfig } from "@/site.config";
import { EntityApi } from "@/lib/api/entity-api";
import { USERS_BASEURL } from "@/lib/api/users";
import type { CoachingSessionCancellation } from "@/types/coaching-session-cancellation";
import type { Id } from "@/types/general";
import type { Option } from "@/types/option";

const CANCELLATIONS_PATH = "/coaching_session_cancellations";
const CANCELLATIONS_BASEURL = `${siteConfig.env.backendServiceURL}${CANCELLATIONS_PATH}`;

/** Matches the SWR key of any cached list of cancellations. */
export const isCancellationListKey = (key: unknown): boolean =>
  Array.isArray(key) && String(key[0]).endsWith(CANCELLATIONS_PATH);

export const CoachingSessionCancellationApi = {
  /** The ones the user hasn't seen, oldest first. */
  list: (userId: Id, organizationId: Id): Promise<CoachingSessionCancellation[]> =>
    EntityApi.listFn<CoachingSessionCancellation>(`${USERS_BASEURL}/${userId}${CANCELLATIONS_PATH}`, {
      params: { organization_id: organizationId },
    }),

  /** Safe to repeat. */
  markSeen: (cancellationId: Id) => EntityApi.postFn(`${CANCELLATIONS_BASEURL}/${cancellationId}/seen`, {}),
};

/** What others canceled of the user's sessions in one organization. None makes no request. */
export function useCoachingSessionCancellationList(userId: Id, organizationId: Option<Id>) {
  const { entities } = EntityApi.useEntityList<CoachingSessionCancellation>(
    `${USERS_BASEURL}/${userId}${CANCELLATIONS_PATH}`,
    async () => (organizationId.some ? CoachingSessionCancellationApi.list(userId, organizationId.val) : []),
    organizationId.some ? { organization_id: organizationId.val } : null
  );
  return { cancellations: entities };
}
