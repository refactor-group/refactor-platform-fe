// Interacts with the coaching_session_series endpoints.

import { siteConfig } from "@/site.config";
import { Id } from "@/types/general";
import { CreateRecurringSessionRequest, RescheduleSeriesRequest } from "@/types/recurrence";
import {
  CoachingSessionSeries,
  CoachingSessionSeriesWithSessions,
  CoachingSessionSeriesRaw,
  CoachingSessionSeriesWithSessionsRaw,
  defaultCoachingSessionSeriesWithSessions,
  parseCoachingSessionSeries,
  parseCoachingSessionSeriesWithSessions,
} from "@/types/coaching-session-series";
import { useState } from "react";
import { useApiSWR } from "@/lib/hooks/use-api-swr";
import { EntityApi } from "./entity-api";
import type { Result } from "neverthrow";
import { sessionGuard } from "@/lib/auth/session-guard";
import { attemptResend, type ResendInviteFailure } from "@/types/resend-invite";

const COACHING_SESSION_SERIES_BASEURL: string = `${siteConfig.env.backendServiceURL}/coaching_session_series`;

/**
 * API client for coaching session series operations.
 *
 * Mirrors the CoachingSessionApi pattern: thin wrappers over the generic
 * EntityApi helpers, with the wire `rule` normalized to domain types at the
 * fetch edge via the `parse*` functions.
 */
export const CoachingSessionSeriesApi = {
  /**
   * Lists series for a coaching relationship (metadata only — no sessions).
   *
   * @param relationshipId Relationship whose series to fetch; null returns [].
   */
  list: (
    relationshipId: Id | null,
    timezone: string
  ): Promise<CoachingSessionSeries[]> => {
    if (!relationshipId) return Promise.resolve([]);
    return EntityApi.listFn<CoachingSessionSeriesRaw, CoachingSessionSeries>(
      COACHING_SESSION_SERIES_BASEURL,
      { params: { coaching_relationship_id: relationshipId } },
      (raw) => parseCoachingSessionSeries(raw, timezone)
    );
  },

  /**
   * Reads one series together with its materialized sessions, date-sorted.
   */
  get: (
    id: Id,
    timezone: string
  ): Promise<CoachingSessionSeriesWithSessions> =>
    EntityApi.getFn<CoachingSessionSeriesWithSessionsRaw>(
      `${COACHING_SESSION_SERIES_BASEURL}/${id}`
    ).then((raw) => parseCoachingSessionSeriesWithSessions(raw, timezone)),

  /**
   * Creates a series and materializes its sessions in one transaction.
   * Returns the series with every created session; the first equals `start_at`.
   */
  create: (
    payload: CreateRecurringSessionRequest,
    timezone: string
  ): Promise<CoachingSessionSeriesWithSessions> =>
    EntityApi.createFn<
      CreateRecurringSessionRequest,
      CoachingSessionSeriesWithSessionsRaw
    >(COACHING_SESSION_SERIES_BASEURL, payload).then((raw) =>
      parseCoachingSessionSeriesWithSessions(raw, timezone)
    ),

  /**
   * Moves the given session and every later one in its series onto a new rule.
   * The series may come back under a new id (a split).
   */
  reschedule: (
    seriesId: Id,
    payload: RescheduleSeriesRequest,
    timezone: string
  ): Promise<CoachingSessionSeriesWithSessions> =>
    EntityApi.createFn<RescheduleSeriesRequest, CoachingSessionSeriesWithSessionsRaw>(
      `${COACHING_SESSION_SERIES_BASEURL}/${seriesId}/reschedule`,
      payload
    ).then((raw) => parseCoachingSessionSeriesWithSessions(raw, timezone)),

  /**
   * Deletes a series and its future sessions; past sessions survive.
   */
  delete: async (id: Id): Promise<CoachingSessionSeriesWithSessions> => {
    await EntityApi.deleteFn<null, void>(
      `${COACHING_SESSION_SERIES_BASEURL}/${id}`
    );
    return defaultCoachingSessionSeriesWithSessions();
  },

  /** Re-sends the series' calendar invite to the coachee. */
  resendInvite: (seriesId: Id): Promise<Result<void, ResendInviteFailure>> =>
    attemptResend(() =>
      sessionGuard.post(`${COACHING_SESSION_SERIES_BASEURL}/${seriesId}/resend_invite`)
    ),
};

/**
 * Fetches the list of series for a relationship (metadata only).
 *
 * @returns { series, isLoading, isError, refresh }
 */
export const useCoachingSessionSeriesList = (
  relationshipId: Id | null,
  timezone: string
) => {
  const params = relationshipId
    ? { coaching_relationship_id: relationshipId }
    : undefined;

  const { entities, isLoading, isError, refresh } =
    EntityApi.useEntityList<CoachingSessionSeries>(
      COACHING_SESSION_SERIES_BASEURL,
      () => CoachingSessionSeriesApi.list(relationshipId, timezone),
      params
    );

  return { series: entities, isLoading, isError, refresh };
};

/**
 * Fetches a single series with its materialized sessions. Expects a real
 * series id — render-guard the consumer so it only mounts once an id is
 * available (see SeriesDetailDialog), rather than passing an empty-string
 * sentinel to suppress the fetch.
 *
 * @returns { series, isLoading, isError, refresh }
 */
export const useCoachingSessionSeries = (id: Id, timezone: string) => {
  const [fallback] = useState(defaultCoachingSessionSeriesWithSessions);
  // The end date is parsed in `timezone`, so each zone keeps its own entry.
  const { data, error, isLoading, mutate } = useApiSWR<CoachingSessionSeriesWithSessions>(
    [`${COACHING_SESSION_SERIES_BASEURL}/${id}`, timezone],
    () => CoachingSessionSeriesApi.get(id, timezone),
    { revalidateIfStale: false, revalidateOnFocus: false, revalidateOnReconnect: false }
  );

  return { series: data ?? fallback, isLoading, isError: error, refresh: mutate };
};

/**
 * Mutation hook for series create/delete with loading + error state
 * and automatic invalidation of series-list cache keys.
 *
 * Note: this only invalidates `coaching_session_series` keys. Because a delete
 * drops future sessions, callers displaying `coaching_sessions` lists must
 * `refresh()` those separately.
 */
export const useCoachingSessionSeriesMutation = (timezone: string) => {
  return EntityApi.useEntityMutation<
    CreateRecurringSessionRequest,
    CoachingSessionSeriesWithSessions
  >(COACHING_SESSION_SERIES_BASEURL, {
    create: (payload) => CoachingSessionSeriesApi.create(payload, timezone),
    delete: CoachingSessionSeriesApi.delete,
  });
};
