// Interacts with the organizations/{organizationId}/user_activity endpoint

import { useMemo } from "react";
import { Id } from "@/types/general";
import { EntityApi } from "../entity-api";
import { ORGANIZATIONS_BASEURL } from "../organizations";
import { type MemberActivity, parseMemberActivity } from "@/types/member-activity";
import { None, Some, type Option } from "@/types/option";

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

/** Each member's activity by user id, once read; None while disabled, loading or failed. */
export const useMemberActivity = (
  organizationId: Id,
  enabled: boolean
): Option<Map<Id, MemberActivity>> => {
  const { entities, isLoading, isError } = EntityApi.useEntityList<MemberActivity>(
    USER_ACTIVITY_URL(organizationId),
    () => UserActivityApi.list(organizationId),
    enabled ? { organizationId } : undefined
  );
  const byUser = useMemo(
    () => new Map(entities.map((activity) => [activity.user_id, activity])),
    [entities]
  );
  return enabled && !isLoading && !isError ? Some(byUser) : None;
};
