// Interacts with the coaching session topics endpoints

import { useState } from "react";
import { useSWRConfig } from "swr";
import { siteConfig } from "@/site.config";
import { Id } from "@/types/general";
import {
  CoachingSessionTopic,
  TopicStatus,
  transformCoachingSessionTopic,
} from "@/types/coaching-session-topic";
import { sessionGuard } from "@/lib/auth/session-guard";
import { EntityApi, ApiResponse } from "./entity-api";

const COACHING_SESSIONS_BASEURL: string = `${siteConfig.env.backendServiceURL}/coaching_sessions`;

const topicsUrl = (coachingSessionId: Id): string =>
  `${COACHING_SESSIONS_BASEURL}/${coachingSessionId}/topics`;

// PUT body is body-only; status goes through the dedicated status sub-route.
interface UpdateTopicFields {
  body: string;
}

/**
 * API client for coaching session topic operations.
 *
 * Topics are nested under a coaching session and arrive server-ordered;
 * never re-sort them client-side.
 */
export const CoachingSessionTopicApi = {
  list: async (coachingSessionId: Id): Promise<CoachingSessionTopic[]> =>
    (
      await EntityApi.listNestedFn<CoachingSessionTopic>(
        COACHING_SESSIONS_BASEURL,
        coachingSessionId,
        "topics",
        {}
      )
    ).map(transformCoachingSessionTopic),

  create: async (
    coachingSessionId: Id,
    body: string
  ): Promise<CoachingSessionTopic> =>
    transformCoachingSessionTopic(
      await EntityApi.createFn<UpdateTopicFields, CoachingSessionTopic>(
        topicsUrl(coachingSessionId),
        { body }
      )
    ),

  update: async (
    coachingSessionId: Id,
    topicId: Id,
    fields: UpdateTopicFields
  ): Promise<CoachingSessionTopic> =>
    transformCoachingSessionTopic(
      await EntityApi.updateFn<UpdateTopicFields, CoachingSessionTopic>(
        `${topicsUrl(coachingSessionId)}/${topicId}`,
        fields
      )
    ),

  delete: async (
    coachingSessionId: Id,
    topicId: Id
  ): Promise<CoachingSessionTopic> =>
    transformCoachingSessionTopic(
      await EntityApi.deleteFn<null, CoachingSessionTopic>(
        `${topicsUrl(coachingSessionId)}/${topicId}`
      )
    ),

  // EntityApi has no PATCH helper; call sessionGuard.patch directly.
  // Whole-list reorder: the FE sends the full ordered id list (`ordered_ids`),
  // never display_order. A non-permutation is rejected 422.
  reorder: async (
    coachingSessionId: Id,
    orderedTopicIds: Id[]
  ): Promise<CoachingSessionTopic[]> => {
    const res = await sessionGuard.patch<ApiResponse<any[]>>(
      `${topicsUrl(coachingSessionId)}/reorder`,
      { ordered_ids: orderedTopicIds }
    );
    return res.data.data.map(transformCoachingSessionTopic);
  },

  // Lifecycle write (Open/Discussed/Deferred). Either participant may set it.
  // Setting Deferred re-parents the topic into the next session (or holds it
  // when none exists yet). The response is the topic at its NEW location, so
  // read `coaching_session_id` to learn where it landed.
  setStatus: async (
    coachingSessionId: Id,
    topicId: Id,
    status: TopicStatus
  ): Promise<CoachingSessionTopic> => {
    const res = await sessionGuard.patch<ApiResponse<any>>(
      `${topicsUrl(coachingSessionId)}/${topicId}/status`,
      { status }
    );
    return transformCoachingSessionTopic(res.data.data);
  },

  // Unified undo (either participant; author-only when undoing a delete).
  // State-derived: reverses whatever undoable op last happened to the topic —
  // a defer/move (returns it to origin, status restored) OR a delete (faithful
  // soft-delete restore: same id/status/position). 422 if nothing to
  // undo. Address it at the topic's CURRENT session. No body.
  undo: async (
    coachingSessionId: Id,
    topicId: Id
  ): Promise<CoachingSessionTopic> => {
    const res = await sessionGuard.post<ApiResponse<any>>(
      `${topicsUrl(coachingSessionId)}/${topicId}/undo`
    );
    return transformCoachingSessionTopic(res.data.data);
  },
};

/**
 * Fetches topics for a coaching session. Keyed on the session-scoped topics
 * URL so topic mutations (which invalidate by URL substring) revalidate it.
 *
 * The fetcher already transforms, so the SWR cache holds wire-normalized
 * `CoachingSessionTopic`s and `topics` keeps a stable reference between renders
 * — letting optimistic writes splice the cache in place (no refetch, no flash).
 */
export const useCoachingSessionTopicList = (coachingSessionId: Id) => {
  const { entities, isLoading, isError, refresh } =
    EntityApi.useEntityList<CoachingSessionTopic>(
      topicsUrl(coachingSessionId),
      () => CoachingSessionTopicApi.list(coachingSessionId),
      coachingSessionId
    );

  return {
    topics: entities,
    isLoading,
    isError,
    refresh,
  };
};

/** Whether an SWR key (a URL or a `[url, params]` tuple) targets `url`, as useEntityMutation matches. */
const targetsUrl = (key: unknown, url: string): boolean => {
  const head = Array.isArray(key) ? key[0] : key;
  return typeof head === "string" && head.includes(url);
};

/**
 * Topic writes that take the session id per call, so one hook serves many
 * sessions. Each success revalidates that session's topics as
 * useEntityMutation does; a delete drops the topic's own keys unrefetched.
 */
export const useCoachingSessionTopicWrites = () => {
  const { mutate } = useSWRConfig();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const revalidate = (sessionId: Id) => mutate((key) => targetsUrl(key, topicsUrl(sessionId)));
  const revalidateAfterDelete = (sessionId: Id, topicId: Id) => {
    const deletedUrl = `${topicsUrl(sessionId)}/${topicId}`;
    const isDeleted = (key: unknown) =>
      typeof key === "string" && (key === deletedUrl || key.startsWith(`${deletedUrl}/`));
    mutate(isDeleted, undefined, { revalidate: false });
    return mutate((key) => !isDeleted(key) && targetsUrl(key, topicsUrl(sessionId)));
  };

  const write = async <R>(operation: () => Promise<R>, settle: () => unknown): Promise<R> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await operation();
      settle();
      return result;
    } catch (err) {
      setError(err instanceof Error ? err : new Error("Unknown error occurred"));
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  return {
    create: (sessionId: Id, body: string) =>
      write(() => CoachingSessionTopicApi.create(sessionId, body), () => revalidate(sessionId)),
    update: (sessionId: Id, topicId: Id, fields: UpdateTopicFields) =>
      write(() => CoachingSessionTopicApi.update(sessionId, topicId, fields), () => revalidate(sessionId)),
    delete: (sessionId: Id, topicId: Id) =>
      write(
        () => CoachingSessionTopicApi.delete(sessionId, topicId),
        () => revalidateAfterDelete(sessionId, topicId)
      ),
    // Revalidates nothing, as before; the caller writes the returned list into the cache.
    reorder: (sessionId: Id, orderedIds: Id[]) => CoachingSessionTopicApi.reorder(sessionId, orderedIds),
    isLoading,
    error,
  };
};

/**
 * Mutation operations for a coaching session's topics, scoped to one session.
 * Binds useCoachingSessionTopicWrites to the session and adds status and undo.
 */
export const useCoachingSessionTopicMutation = (coachingSessionId: Id) => {
  const writes = useCoachingSessionTopicWrites();

  return {
    create: (body: string) => writes.create(coachingSessionId, body),
    update: (topicId: Id, fields: UpdateTopicFields) =>
      writes.update(coachingSessionId, topicId, fields),
    delete: (topicId: Id) => writes.delete(coachingSessionId, topicId),
    reorder: (orderedIds: Id[]) => writes.reorder(coachingSessionId, orderedIds),
    setStatus: (topicId: Id, status: TopicStatus) =>
      CoachingSessionTopicApi.setStatus(coachingSessionId, topicId, status),
    // Address undo at the topic's CURRENT session — after a move that's the
    // destination (not this hook's bound session), so it takes an explicit id.
    // Faithfully reverses a defer OR a delete; the server derives which.
    undo: (sessionId: Id, topicId: Id) =>
      CoachingSessionTopicApi.undo(sessionId, topicId),
    isLoading: writes.isLoading,
    error: writes.error,
  };
};
