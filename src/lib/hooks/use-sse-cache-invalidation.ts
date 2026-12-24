"use client";

import { useCallback, useEffect, useRef } from 'react';
import { useSWRConfig, type ScopedMutator } from 'swr';
import { siteConfig } from '@/site.config';
import type { Agreement } from '@/types/agreement';
import type { Id } from '@/types/general';
import { None, Some, type Option } from '@/types/option';
import { useSSEEventHandler } from './use-sse-event-handler';

/**
 * Returns true when the given SWR cache URL belongs to `baseUrl` and has
 * `endpointPath` as a path segment — i.e. the path ends with it, has a
 * subpath under it, or has a query string following it.
 *
 * This is deliberately loose enough to catch nested endpoints like
 * `/users/{id}/actions` when invalidating `/actions`. The previous
 * implementation used a substring check against `${baseUrl}${endpointPath}`,
 * which only matched the literal top-level path and silently skipped
 * user-scoped and relationship-scoped caches.
 *
 * `endpointPath` is a pattern (callers may pass `[^/]+`), so wrap any id that
 * came from a response in {@link escapeRegExp}.
 */
/** Text matched literally inside an `endpointPath` pattern. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchesEndpoint(
  url: string,
  baseUrl: string,
  endpointPath: string,
): boolean {
  if (!url.startsWith(baseUrl)) return false;
  const pattern = new RegExp(`${endpointPath}(/|\\?|$)`);
  return pattern.test(url);
}

/** The URL an SWR key was built from: the key itself, or a tuple key's first element. */
function keyUrl(key: unknown): Option<string> {
  const url = Array.isArray(key) ? key[0] : key;
  return typeof url === 'string' ? Some(url) : None;
}

/**
 * Revalidates every SWR cache entry whose URL satisfies `matches`, keeping
 * current data on screen while the refetch runs. Writing `undefined` (SWR's
 * default) would empty lists for a beat and remount their subtrees, a visible flash.
 */
function revalidateWhere(mutate: ScopedMutator, matches: (url: string) => boolean) {
  return mutate(keyMatcher(matches), undefined, { revalidate: true, populateCache: false });
}

function keyMatcher(matches: (url: string) => boolean) {
  return (key: unknown) => {
    const url = keyUrl(key);
    return url.some && matches(url.val);
  };
}

/** Revalidates every SWR cache entry whose URL matches `endpointPath` at any depth (see {@link matchesEndpoint}). */
export function revalidateEndpointCaches(
  mutate: ScopedMutator,
  baseUrl: string,
  endpointPath: string,
) {
  return revalidateWhere(mutate, (url) => matchesEndpoint(url, baseUrl, endpointPath));
}

/** As {@link revalidateEndpointCaches}, but resolves only once every refetch has landed. */
export function refetchEndpointCaches(mutate: ScopedMutator, baseUrl: string, endpointPath: string) {
  return mutate(keyMatcher((url) => matchesEndpoint(url, baseUrl, endpointPath)));
}

/** Covers both goal progress endpoints: one goal's, and a relationship's goal list. */
export function revalidateGoalProgressCaches(mutate: ScopedMutator, baseUrl: string) {
  return Promise.all([
    revalidateEndpointCaches(mutate, baseUrl, '/goals/[^/]+/progress'),
    revalidateEndpointCaches(mutate, baseUrl, '/goal_progress'),
  ]);
}

/** Refetches busy times: a coach's sessions with other people send the viewer no events. */
export function useRefreshBusyTimes(): () => Promise<unknown> {
  const { mutate } = useSWRConfig();
  return () => revalidateEndpointCaches(mutate, siteConfig.env.backendServiceURL, '/busy_times');
}

/** A stable callback that revalidates every coaching session and session request cache. */
export function useRefreshCoachingSessions(): () => Promise<unknown> {
  const { mutate } = useSWRConfig();
  return useCallback(
    () =>
      Promise.all(
        ['/coaching_sessions', '/coaching_session_requests'].map((path) =>
          refetchEndpointCaches(mutate, siteConfig.env.backendServiceURL, path)
        )
      ),
    [mutate]
  );
}

/**
 * Returns true when the given SWR cache URL is one of `sessionId`'s transcript
 * suggestion lists, with or without a query string or subpath.
 */
export function matchesSessionSuggestions(
  url: string,
  baseUrl: string,
  sessionId: Id,
): boolean {
  const prefix = `${baseUrl}/coaching_sessions/${sessionId}/transcript_suggestions`;
  if (!url.startsWith(prefix)) return false;
  const next = url.charAt(prefix.length);
  return next === '' || next === '/' || next === '?';
}

/**
 * Upsert an agreement into a cached list: replace in place if its id is already
 * present (an update), otherwise append (a create). Returns a new array; never
 * mutates the input.
 */
export function upsertAgreementInList(
  list: Agreement[],
  agreement: Agreement,
): Agreement[] {
  const idx = list.findIndex((a) => a.id === agreement.id);
  if (idx === -1) return [...list, agreement];
  const next = [...list];
  next[idx] = agreement;
  return next;
}

/** Remove an agreement from a cached list by id. Returns a new array. */
export function removeAgreementFromList(
  list: Agreement[],
  agreementId: Id,
): Agreement[] {
  return list.filter((a) => a.id !== agreementId);
}

const RESYNC_JITTER_MAX_MS = 2000;

// Every endpoint family an event handler below invalidates.
const SSE_BACKED_ENDPOINTS = [
  '/actions',
  '/agreements',
  '/goals',
  '/goal_progress',
  '/coaching_sessions',
  '/coaching_session_series',
  '/coaching_session_requests',
  '/coaching_session_cancellations',
  '/coaching_relationships',
  '/busy_times',
  '/transcriptions',
] as const;

/**
 * Refetches the SSE-backed caches each time `reconnects` rises. The server
 * doesn't replay events, so anything sent while disconnected is lost.
 */
function useResyncOnReconnect(reconnects: number, mutate: ScopedMutator, baseUrl: string) {
  const pending = useRef<Option<ReturnType<typeof setTimeout>>>(None);
  const handled = useRef(0);

  useEffect(() => {
    // Jitter spreads the refetch after a restart. A pending one covers this reopen;
    // restarting it would let a flapping stream postpone it forever.
    if (reconnects === handled.current) return;
    handled.current = reconnects;
    if (pending.current.some) return;
    pending.current = Some(
      setTimeout(() => {
        pending.current = None;
        void revalidateWhere(mutate, (url) =>
          SSE_BACKED_ENDPOINTS.some((path) => matchesEndpoint(url, baseUrl, path))
        );
        console.log('[SSE] Revalidated SSE-backed caches after reconnect');
      }, Math.random() * RESYNC_JITTER_MAX_MS)
    );
  }, [reconnects, mutate, baseUrl]);

  useEffect(
    () => () => {
      if (pending.current.some) clearTimeout(pending.current.val);
      pending.current = None;
    },
    []
  );
}

export function useSSECacheInvalidation(eventSource: EventSource | null, reconnects: number) {
  const { mutate } = useSWRConfig();
  const baseUrl = siteConfig.env.backendServiceURL;

  /**
   * Invalidates SWR cache entries for a specific API endpoint.
   *
   * Matches the endpoint at any path depth — `/actions` catches both the
   * top-level `/actions[/{id}][?...]` endpoint and nested forms like
   * `/users/{id}/actions[?...]` and `/organizations/{org}/coaching_relationships/{rel}/actions[?...]`.
   */
  const invalidateEndpoint = useCallback((endpointPath: string, eventName: string) => {
    revalidateEndpointCaches(mutate, baseUrl, endpointPath);
    console.log(`[SSE] Revalidated ${endpointPath} cache after ${eventName}`);
  }, [mutate, baseUrl]);

  /**
   * Invalidates session-scoped goal caches: both per-session caches
   * (e.g. /coaching_sessions/{id}/goals) and the batch endpoint cache
   * (e.g. /coaching_sessions/goals?coaching_relationship_id=...).
   */
  const invalidateSessionGoals = useCallback((eventName: string) => {
    const sessionGoalsPattern = `${baseUrl}/coaching_sessions/`;
    revalidateWhere(mutate, (url) =>
      url.startsWith(sessionGoalsPattern) &&
      // Per-session /coaching_sessions/{id}/goals, or the batch /coaching_sessions/goals?...
      (url.endsWith('/goals') || url.includes('/coaching_sessions/goals?'))
    );
    console.log(`[SSE] Revalidated session-scoped goal caches after ${eventName}`);
  }, [mutate, baseUrl]);

  /** Revalidates only the named session's transcript suggestion caches. */
  const invalidateSessionSuggestions = useCallback((sessionId: Id, eventName: string) => {
    revalidateWhere(mutate, (url) => matchesSessionSuggestions(url, baseUrl, sessionId));
    console.log(`[SSE] Revalidated session ${sessionId} suggestion caches after ${eventName}`);
  }, [mutate, baseUrl]);

  // Route the patch by the payload entity's coaching_session_id, not the
  // relationship-scoped envelope, since the list cache is session-keyed.
  const agreementsUrl = `${baseUrl}/agreements`;

  const isAgreementListKey = useCallback(
    (key: unknown): key is [string, { coaching_session_id?: Id }] =>
      Array.isArray(key) && typeof key[0] === 'string' && key[0] === agreementsUrl,
    [agreementsUrl],
  );

  // Payload entity shares the cached entities' raw (untransformed) shape, so it
  // drops in directly. Skip caches with no loaded list to avoid a partial write.
  const upsertAgreement = useCallback(
    (agreement: Agreement, eventName: string) => {
      mutate(
        (key) =>
          isAgreementListKey(key) &&
          key[1]?.coaching_session_id === agreement.coaching_session_id,
        (current: Agreement[] | undefined) =>
          current ? upsertAgreementInList(current, agreement) : current,
        { revalidate: false },
      );
      console.log(`[SSE] Patched agreement ${agreement.id} in cache after ${eventName}`);
    },
    [mutate, isAgreementListKey],
  );

  // Delete payload carries no session id, so scan every list cache (ids are unique).
  const removeAgreement = useCallback(
    (agreementId: Id, eventName: string) => {
      mutate(
        (key) => isAgreementListKey(key),
        (current: Agreement[] | undefined) =>
          current ? removeAgreementFromList(current, agreementId) : current,
        { revalidate: false },
      );
      console.log(`[SSE] Removed agreement ${agreementId} from cache after ${eventName}`);
    },
    [mutate, isAgreementListKey],
  );

  // ACTION EVENTS - Invalidate only /actions endpoint
  useSSEEventHandler(eventSource, 'action_created', () => {
    invalidateEndpoint('/actions', 'action_created');
  });

  useSSEEventHandler(eventSource, 'action_updated', () => {
    invalidateEndpoint('/actions', 'action_updated');
  });

  useSSEEventHandler(eventSource, 'action_deleted', () => {
    invalidateEndpoint('/actions', 'action_deleted');
  });

  // AGREEMENT EVENTS - Fine-grained: patch the session's cached list in place
  // from the entity in the payload (no refetch). Relationship-scoped on the wire,
  // but routed to the right session cache via the entity's coaching_session_id.
  useSSEEventHandler(eventSource, 'agreement_created', (event) => {
    upsertAgreement(event.data.agreement, 'agreement_created');
  });

  useSSEEventHandler(eventSource, 'agreement_updated', (event) => {
    upsertAgreement(event.data.agreement, 'agreement_updated');
  });

  useSSEEventHandler(eventSource, 'agreement_deleted', (event) => {
    removeAgreement(event.data.agreement_id, 'agreement_deleted');
  });

  // GOAL EVENTS - Invalidate /goals and session-scoped goal caches (join table)
  useSSEEventHandler(eventSource, 'goal_created', () => {
    invalidateEndpoint('/goals', 'goal_created');
    invalidateSessionGoals('goal_created');
  });

  useSSEEventHandler(eventSource, 'goal_updated', () => {
    invalidateEndpoint('/goals', 'goal_updated');
    invalidateSessionGoals('goal_updated');
  });

  useSSEEventHandler(eventSource, 'goal_deleted', () => {
    invalidateEndpoint('/goals', 'goal_deleted');
    invalidateSessionGoals('goal_deleted');
  });

  // COACHING SESSION GOAL EVENTS (join table) - Invalidate session-scoped goal caches
  useSSEEventHandler(eventSource, 'coaching_session_goal_created', () => {
    invalidateSessionGoals('coaching_session_goal_created');
  });

  useSSEEventHandler(eventSource, 'coaching_session_goal_deleted', () => {
    invalidateSessionGoals('coaching_session_goal_deleted');
  });

  // MEETING RECORDING EVENTS - Invalidate the meeting_recording endpoint for the session
  useSSEEventHandler(eventSource, 'meeting_recording_updated', () => {
    invalidateEndpoint('/meeting_recording', 'meeting_recording_updated');
  });

  // TRANSCRIPTION EVENTS - Invalidate transcriptions and transcript_segments endpoints
  // The /transcriptions pattern also matches .../transcriptions/{id}/transcription_segments,
  // which is intentional: when a transcription completes the segments were just written.
  useSSEEventHandler(eventSource, 'transcription_updated', () => {
    invalidateEndpoint('/transcriptions', 'transcription_updated');
  });

  // TOPIC EVENTS - Invalidate session-scoped topic lists
  // (/coaching_sessions/{id}/topics). Coarse-by-design: the event carries no
  // topic data, so we refetch. Covers the other participant's edits AND the
  // server-side carry-over copy on a new session's first read. Session lists
  // refresh too: they carry each session's topics (counts and readiness).
  useSSEEventHandler(eventSource, 'topics_changed', () => {
    invalidateEndpoint('/topics', 'topics_changed');
    invalidateEndpoint('/coaching_sessions', 'topics_changed');
  });

  // COACHING SESSION TITLE EVENTS - Coarse (parity with topics_changed): the
  // event carries no title, so refetch the reads that surface display_title.
  useSSEEventHandler(eventSource, 'coaching_session_title_updated', () => {
    invalidateEndpoint('/coaching_sessions', 'coaching_session_title_updated');
  });

  // RELATIONSHIP KIND EVENTS - Roles and capabilities come from the relationship;
  // session lists carry them, and action and suggestion visibility follow.
  // /coaching_sessions also covers each session's transcript suggestions.
  useSSEEventHandler(eventSource, 'coaching_relationship_kind_changed', () => {
    invalidateEndpoint('/coaching_relationships', 'coaching_relationship_kind_changed');
    invalidateEndpoint('/coaching_sessions', 'coaching_relationship_kind_changed');
    invalidateEndpoint('/actions', 'coaching_relationship_kind_changed');
    invalidateEndpoint('/coaching_session_requests', 'coaching_relationship_kind_changed');
  });

  // SCHEDULE EVENTS - Coarse: a session or series was scheduled, moved or cancelled,
  // or a request to move one, or for a new one, changed.
  // Goal progress carries each goal's linked session count and last session date.
  useSSEEventHandler(eventSource, 'coaching_sessions_changed', () => {
    invalidateEndpoint('/coaching_sessions', 'coaching_sessions_changed');
    invalidateEndpoint('/coaching_session_series', 'coaching_sessions_changed');
    invalidateEndpoint('/coaching_session_requests', 'coaching_sessions_changed');
    invalidateEndpoint('/coaching_session_cancellations', 'coaching_sessions_changed');
    invalidateEndpoint('/busy_times', 'coaching_sessions_changed');
    void revalidateGoalProgressCaches(mutate, baseUrl);
  });

  useResyncOnReconnect(reconnects, mutate, baseUrl);

  // TRANSCRIPT SUGGESTION EVENTS - Coarse: refetch the session's suggestion lists.
  useSSEEventHandler(eventSource, 'transcript_suggestions_changed', (event) => {
    invalidateSessionSuggestions(event.data.coaching_session_id, 'transcript_suggestions_changed');
  });
}
