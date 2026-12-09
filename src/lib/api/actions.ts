// Interacts with the action endpoints for CRUD operations
// Note: For fetching lists of actions, use user-actions.ts instead

import { useCallback } from "react";
import { useSWRConfig } from "swr";
import { siteConfig } from "@/site.config";
import { refetchEndpointCaches, revalidateEndpointCaches } from "@/lib/hooks/use-sse-cache-invalidation";
import { Id } from "@/types/general";
import { Action, defaultAction, serializeAction, type ActionWire } from "@/types/action";
import { EntityApi } from "./entity-api";

const ACTIONS_BASEURL: string = `${siteConfig.env.backendServiceURL}/actions`;

/**
 * API client for action CRUD operations.
 *
 * This object provides functions for creating, reading, updating, and deleting actions.
 * For fetching lists of actions, use UserActionsApi from user-actions.ts instead.
 */
export const ActionApi = {
  /**
   * Fetches a single action by its ID.
   *
   * @param id The ID of the action to retrieve
   * @returns Promise resolving to the Action object
   */
  get: async (id: Id): Promise<Action> =>
    EntityApi.getFn<Action>(`${ACTIONS_BASEURL}/${id}`),

  /**
   * Creates a new action.
   *
   * @param action The action data to create
   * @returns Promise resolving to the created Action object
   */
  create: async (action: Action): Promise<Action> =>
    EntityApi.createFn<ActionWire, Action>(ACTIONS_BASEURL, serializeAction(action)),

  createNested: async (_id: Id, _entity: Action): Promise<Action> => {
    throw new Error("Create nested operation not implemented");
  },

  /**
   * Updates an existing action.
   *
   * @param id The ID of the action to update
   * @param action The updated action data
   * @returns Promise resolving to the updated Action object
   */
  update: async (id: Id, action: Action): Promise<Action> =>
    EntityApi.updateFn<ActionWire, Action>(`${ACTIONS_BASEURL}/${id}`, serializeAction(action)),

  /**
   * Deletes an action.
   *
   * @param id The ID of the action to delete
   * @returns Promise resolving to the deleted Action object
   */
  delete: async (id: Id): Promise<Action> =>
    EntityApi.deleteFn<null, Action>(`${ACTIONS_BASEURL}/${id}`),

  /**
   * Deletes an action nested under another entity (foreign key relationship).
   *
   * @param entityId The ID of the entity under which to delete the action
   * @param actionId The ID of the action to delete
   * @returns Promise resolving to the deleted Action object
   */
  deleteNested: async (_entityId: Id, _actionId: Id): Promise<Action> => {
    throw new Error("Delete nested operation not implemented");
  },
};

/**
 * A custom React hook that fetches a single action by its ID.
 * This hook uses SWR to efficiently fetch and cache action data.
 * It does not automatically revalidate the data on window focus, reconnect, or when data becomes stale.
 *
 * @param id The ID of the action to fetch. If null or undefined, no fetch will occur.
 * @returns An object containing:
 *
 * * action: The fetched Action object, or a default action if not yet loaded
 * * isLoading: Boolean indicating if the data is currently being fetched
 * * isError: Error object if the fetch operation failed, undefined otherwise
 * * refresh: Function to manually trigger a refresh of the data
 */
export const useAction = (id: Id) => {
  const url = id ? `${ACTIONS_BASEURL}/${id}` : null;
  const fetcher = () => ActionApi.get(id);

  const { entity, isLoading, isError, refresh } = EntityApi.useEntity<Action>(
    url,
    fetcher,
    defaultAction()
  );

  return {
    action: entity,
    isLoading,
    isError,
    refresh,
  };
};

/**
 * Refreshes every cached action list, nested ones included (relationship,
 * session and user lists, and the header's open action count).
 */
export const useRefreshActionLists = () => {
  const { mutate } = useSWRConfig();
  return useCallback(
    () => revalidateEndpointCaches(mutate, siteConfig.env.backendServiceURL, "/actions"),
    [mutate]
  );
};

/** As {@link useRefreshActionLists}, but resolves once the refetched lists are in the cache. */
export const useRefetchActionLists = () => {
  const { mutate } = useSWRConfig();
  return useCallback(
    () => refetchEndpointCaches(mutate, siteConfig.env.backendServiceURL, "/actions"),
    [mutate]
  );
};

/**
 * A custom React hook that provides mutation operations for actions with loading and error state management.
 * This hook simplifies creating, updating, and deleting actions while handling loading states,
 * error management, and cache invalidation automatically.
 *
 * @returns An object containing:
 * create: Function to create a new action
 * update: Function to update an existing action
 * delete: Function to delete an action
 * isLoading: Boolean indicating if any operation is in progress
 * error: Error object if the last operation failed, null otherwise
 */
export const useActionMutation = () => {
  const refreshActionLists = useRefreshActionLists();
  const mutation = EntityApi.useEntityMutation<Action>(ACTIONS_BASEURL, {
    create: ActionApi.create,
    createNested: ActionApi.createNested,
    update: ActionApi.update,
    delete: ActionApi.delete,
    deleteNested: ActionApi.deleteNested,
  });

  // useEntityMutation only refreshes keys under /actions.
  const refreshingNested =
    <A extends unknown[], R>(operation: (...args: A) => Promise<R>) =>
    async (...args: A) => {
      const result = await operation(...args);
      refreshActionLists();
      return result;
    };

  return {
    ...mutation,
    create: refreshingNested(mutation.create),
    createNested: refreshingNested(mutation.createNested),
    update: refreshingNested(mutation.update),
    delete: refreshingNested(mutation.delete),
    deleteNested: refreshingNested(mutation.deleteNested),
  };
};
