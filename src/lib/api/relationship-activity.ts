// Interacts with the organizations/{organizationId}/coaching_relationships/{relationshipId}/activity endpoint

import { Id } from "@/types/general";
import { None } from "@/types/option";
import { EntityApi } from "./entity-api";
import { ORGANIZATIONS_BASEURL } from "./organizations";
import {
  type RelationshipActivity,
  parseRelationshipActivity,
} from "@/types/relationship-activity";

const RELATIONSHIP_ACTIVITY_URL = (organizationId: Id, relationshipId: Id) =>
  `${ORGANIZATIONS_BASEURL}/${organizationId}/coaching_relationships/${relationshipId}/activity`;

export const RelationshipActivityApi = {
  get: async (organizationId: Id, relationshipId: Id): Promise<RelationshipActivity> => {
    const raw = await EntityApi.getFn<unknown>(RELATIONSHIP_ACTIVITY_URL(organizationId, relationshipId));
    const activity = parseRelationshipActivity(raw);
    if (activity.none) throw new Error("Unreadable relationship activity");
    return activity.val;
  },
};

export type RelationshipActivityState =
  | { kind: "loading" }
  | { kind: "loaded"; activity: RelationshipActivity }
  | { kind: "failed" };

// Never shown: the hook reads `loaded`, not `entity`.
const UNUSED_DEFAULT: RelationshipActivity = { user_id: "", last_active_at: None };

/** The other participant's activity, read only while `open`, and every minute while it stays open. */
export const useRelationshipActivity = (
  organizationId: Id,
  relationshipId: Id,
  open: boolean
): RelationshipActivityState => {
  const { loaded, isError } = EntityApi.useEntity<RelationshipActivity>(
    open ? RELATIONSHIP_ACTIVITY_URL(organizationId, relationshipId) : null,
    () => RelationshipActivityApi.get(organizationId, relationshipId),
    UNUSED_DEFAULT,
    // Each open shows the cached value at once, then refetches it.
    { refreshInterval: 60_000, revalidateIfStale: true }
  );
  if (loaded.some) return { kind: "loaded", activity: loaded.val };
  if (isError) return { kind: "failed" };
  return { kind: "loading" };
};
