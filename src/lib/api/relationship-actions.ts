// Relationship actions API — routes between two backend endpoints:
//   - Single relationship: GET /organizations/{org}/coaching_relationships/{rel}/actions
//   - Batch (all relationships): GET /organizations/{org}/coaching_relationships/actions?assignee=...

import { useEffect, useMemo, useRef } from "react";
import { useSWRConfig, type SWRConfiguration } from "swr";
import { useApiSWR } from "@/lib/hooks/use-api-swr";
import { matchesEndpoint } from "@/lib/hooks/use-sse-cache-invalidation";
import { siteConfig } from "@/site.config";
import { Id } from "@/types/general";
import {
  type Action,
  type ActionWithAssigneesWire,
  type BatchRelationshipActionsResponse,
  transformActionWithAssignees,
} from "@/types/action";
import {
  type AssigneeScope,
  UserActionsAssigneeFilter,
} from "@/types/assigned-actions";
import { ApiResponse } from "./entity-api";
import { buildQueryString } from "./query-params";
import { sessionGuard } from "@/lib/auth/session-guard";

const ORGANIZATIONS_BASEURL = `${siteConfig.env.backendServiceURL}/organizations`;
const COACHING_RELATIONSHIPS_PATH = "coaching_relationships";

/** Query parameters for relationship actions endpoints. */
export interface RelationshipActionsParams {
  /** Scopes the batch endpoint by assignee role (coach, coachee, or a UUID). */
  assignee?: AssigneeScope | Id;
  coaching_relationship_id?: Id;
  assignee_filter?: UserActionsAssigneeFilter;
  status?: string;
  sort_by?: string;
  sort_order?: string;
}

/** Builds the query string for relationship action endpoints. */
export function relationshipQueryString(params: RelationshipActionsParams): string {
  return buildQueryString({
    assignee: params.assignee,
    assignee_filter: params.assignee_filter,
    status: params.status,
    sort_by: params.sort_by,
    sort_order: params.sort_order,
  });
}

export function relationshipActionsUrl(orgId: Id, params: RelationshipActionsParams): string {
  const relId = params.coaching_relationship_id;
  const qs = relationshipQueryString(params);
  if (relId) {
    return `${ORGANIZATIONS_BASEURL}/${orgId}/${COACHING_RELATIONSHIPS_PATH}/${relId}/actions${qs}`;
  }
  return `${ORGANIZATIONS_BASEURL}/${orgId}/${COACHING_RELATIONSHIPS_PATH}/actions${qs}`;
}

/**
 * Forgets an organization's cached action lists once it's no longer current.
 * While away its lists have no subscribers, so action saves and SSE events
 * can't refresh them; forgetting makes a return fetch fresh instead of
 * showing a stale list.
 */
export function useForgetActionsOnOrganizationChange(currentOrganizationId: Id | null) {
  const { mutate } = useSWRConfig();
  const previous = useRef(currentOrganizationId);

  useEffect(() => {
    const left = previous.current;
    previous.current = currentOrganizationId;
    if (!left || left === currentOrganizationId) return;
    const leftBaseUrl = `${ORGANIZATIONS_BASEURL}/${left}/${COACHING_RELATIONSHIPS_PATH}`;
    // Writing undefined clears the data; `revalidate` also drops SWR's record
    // of the last request, which a return within the dedupe window would
    // otherwise reuse. With no subscribers nothing is fetched now.
    mutate(
      (key) => typeof key === "string" && matchesEndpoint(key, leftBaseUrl, "/actions"),
      undefined,
      { revalidate: true }
    );
  }, [currentOrganizationId, mutate]);
}

type ActionsByRelationship = Record<Id, Action[]>;

async function fetchSingleRelationshipActions(url: string, relId: Id): Promise<ActionsByRelationship> {
  const response =
    await sessionGuard.get<ApiResponse<ActionWithAssigneesWire[]>>(url);
  return { [relId]: response.data.data.map(transformActionWithAssignees) };
}

async function fetchBatchRelationshipActions(url: string): Promise<ActionsByRelationship> {
  const response =
    await sessionGuard.get<ApiResponse<BatchRelationshipActionsResponse>>(url);
  const grouped = response.data.data.actions_by_relationship;
  return Object.fromEntries(
    Object.entries(grouped).map(([relId, actions]) => [relId, actions.map(transformActionWithAssignees)])
  );
}

/**
 * Fetches relationship actions, grouped by relationship id.
 *
 * Routes to the appropriate backend endpoint:
 * - When coaching_relationship_id is set: single-relationship endpoint
 * - Otherwise: batch endpoint returning actions for all relationships
 */
function useRelationshipActionsSWR(
  orgId: Id | null,
  params: RelationshipActionsParams,
  options?: SWRConfiguration<ActionsByRelationship>
) {
  const url = orgId ? relationshipActionsUrl(orgId, params) : null;
  const relId = params.coaching_relationship_id;

  return useApiSWR<ActionsByRelationship>(
    url,
    // SWR only invokes the fetcher when key (url) is non-null
    () => (relId ? fetchSingleRelationshipActions(url!, relId) : fetchBatchRelationshipActions(url!)),
    { revalidateOnMount: true, shouldRetryOnError: false, ...options }
  );
}

/**
 * Relationship actions as one flat list.
 *
 * @param orgId Organization ID, or null to skip fetching
 * @param params Query parameters for filtering and sorting
 * @param options SWR overrides, e.g. to turn off focus revalidation
 */
export function useBatchRelationshipActions(
  orgId: Id | null,
  params: RelationshipActionsParams,
  options?: SWRConfiguration
) {
  const { data, error, isLoading, mutate } = useRelationshipActionsSWR(orgId, params, options);
  const actions = useMemo(() => (data ? Object.values(data).flat() : []), [data]);

  return {
    actions,
    isLoading,
    isError: !!error,
    refresh: mutate,
  };
}

/** Relationship actions grouped by relationship id, from the same cache entry as the flat list. */
export function useBatchRelationshipActionsGrouped(
  orgId: Id | null,
  params: RelationshipActionsParams,
  options?: SWRConfiguration
) {
  const { data, error, isLoading, mutate } = useRelationshipActionsSWR(orgId, params, options);
  const actionsByRelationship: ReadonlyMap<Id, Action[]> = useMemo(
    () => new Map(Object.entries(data ?? {})),
    [data]
  );

  return {
    actionsByRelationship,
    isLoading,
    isError: !!error,
    refresh: mutate,
  };
}
