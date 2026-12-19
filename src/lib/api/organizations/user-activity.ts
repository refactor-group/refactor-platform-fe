// Interacts with the organizations/{organizationId}/user_activity endpoint

import { useCallback, useMemo } from "react";
import { Id } from "@/types/general";
import { EntityApi } from "../entity-api";
import { ORGANIZATIONS_BASEURL } from "../organizations";
import { type MemberActivity, parseMemberActivity } from "@/types/member-activity";

const USER_ACTIVITY_URL = (organizationId: Id) =>
  `${ORGANIZATIONS_BASEURL}/${organizationId}/user_activity`;

export const UserActivityApi = {
  /** Readable by the organization's admins and super admins only. */
  list: async (organizationId: Id): Promise<MemberActivity[]> => {
    const raw = await EntityApi.listFn<unknown>(USER_ACTIVITY_URL(organizationId), {});
    return raw.flatMap((item) => {
      const activity = parseMemberActivity(item);
      return activity.some ? [activity.val] : [];
    });
  },
};

export type MemberActivityState =
  | { kind: "loading" }
  | { kind: "loaded"; byUser: Map<Id, MemberActivity> }
  | { kind: "failed"; retry: () => void };

/** Each member's activity by user id. */
export const useMemberActivity = (organizationId: Id): MemberActivityState => {
  const { entities, isLoading, isError, refresh } = EntityApi.useEntityList<MemberActivity>(
    USER_ACTIVITY_URL(organizationId),
    () => UserActivityApi.list(organizationId),
    { organizationId }
  );
  const byUser = useMemo(
    () => new Map(entities.map((activity) => [activity.user_id, activity])),
    [entities]
  );
  const retry = useCallback(() => void refresh(), [refresh]);
  if (isError) return { kind: "failed", retry };
  if (isLoading) return { kind: "loading" };
  return { kind: "loaded", byUser };
};
