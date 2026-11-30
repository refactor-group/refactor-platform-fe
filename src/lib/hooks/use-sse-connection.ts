"use client";

import { useEffect, useState } from 'react';
import { siteConfig } from '@/site.config';
import { useSSEConnectionStore } from '@/lib/contexts/sse-connection-context';
import { logoutCleanupRegistry } from '@/lib/hooks/logout-cleanup-registry';
import { UserApi } from '@/lib/api/users';
import { httpStatusOf } from '@/types/entity-api-error';
import type { Id } from '@/types/general';
import { None, Some, type Option } from '@/types/option';

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 30_000;
// Staying open this long counts as recovered, so backoff starts over.
const STABLE_OPEN_MS = 30_000;

/** Exponential backoff with jitter: half fixed, half random, capped. */
export function reconnectDelay(attempt: number): number {
  const ceiling = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** attempt);
  return ceiling / 2 + Math.random() * (ceiling / 2);
}

export interface SSEConnection {
  eventSource: EventSource | null;
  /** Counts opens that may have missed events: any after a drop or failure. */
  reconnects: number;
}

/**
 * Opens the live-update stream while logged in. The browser retries network drops
 * itself; after an HTTP error it gives up, so this reopens the stream with backoff.
 * A stream is per user, so a new userId opens a new one.
 */
export function useSSEConnection(isLoggedIn: boolean, userId: Id): SSEConnection {
  const [eventSource, setEventSource] = useState<EventSource | null>(null);
  const [reconnects, setReconnects] = useState(0);

  // Get store instance directly - Zustand actions are stable and don't need to be in dependencies
  const store = useSSEConnectionStore((state) => state);

  useEffect(() => {
    if (!isLoggedIn) {
      setEventSource((prev) => {
        prev?.close();
        return null;
      });
      store.setDisconnected();
      return;
    }

    let source: Option<EventSource> = None;
    let retry: Option<ReturnType<typeof setTimeout>> = None;
    let attempt = 0;
    let stable: Option<ReturnType<typeof setTimeout>> = None;
    let disrupted = false;
    let stopped = false;

    // Waits for the login check so an expired login can't stack up retries:
    // a 401 makes the session guard sign out, which ends this effect.
    const reconnectUnlessSignedOut = async () => {
      const signedOut = await UserApi.get(userId).then(
        () => false,
        (err) => {
          const status = httpStatusOf(err);
          return status.some && status.val === 401;
        }
      );
      if (stopped || signedOut) return;
      const delay = reconnectDelay(attempt++);
      console.log(`[SSE] Reconnecting in ${Math.round(delay)}ms`);
      retry = Some(
        setTimeout(() => {
          store.setReconnecting();
          connect();
        }, delay)
      );
    };

    function clearStable() {
      if (stable.some) clearTimeout(stable.val);
      stable = None;
    }

    function connect() {
      retry = None;
      const next = new EventSource(`${siteConfig.env.backendServiceURL}/sse`, {
        withCredentials: true,
      });

      next.onopen = () => {
        console.log('[SSE] Connection established');
        stable = Some(
          setTimeout(() => {
            attempt = 0;
            stable = None;
          }, STABLE_OPEN_MS)
        );
        store.setConnected();
        if (disrupted) setReconnects((n) => n + 1);
      };

      next.onerror = (error) => {
        console.error('[SSE] Connection error:', error);
        disrupted = true;
        clearStable();
        if (next.readyState === EventSource.CONNECTING) {
          // Network drop: the browser retries on its own.
          store.setReconnecting();
          return;
        }
        // HTTP error (401, 5xx during a deploy): the browser has given up.
        next.close();
        store.setError('Connection failed', attempt);
        void reconnectUnlessSignedOut();
      };

      source = Some(next);
      setEventSource(next);
    }

    const stop = () => {
      stopped = true;
      clearStable();
      if (retry.some) clearTimeout(retry.val);
      if (source.some) source.val.close();
    };

    store.setConnecting();
    connect();

    const unregisterCleanup = logoutCleanupRegistry.register(() => {
      console.log('[SSE] Cleaning up connection on logout');
      stop();
    });

    return () => {
      stop();
      store.setDisconnected();
      unregisterCleanup();
    };
    // Zustand actions are stable and never change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn, userId]);

  return { eventSource, reconnects };
}
