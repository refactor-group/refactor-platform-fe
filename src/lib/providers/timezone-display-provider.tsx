"use client";

import { type ReactNode, createContext, useCallback, useEffect, useMemo, useState } from "react";
import { useStore } from "zustand";

import { useBrowserTimezone } from "@/lib/hooks/use-browser-timezone";
import { useNow } from "@/lib/hooks/use-now";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import {
  TIMEZONE_DISPLAY_STORAGE_KEY,
  answeredIn,
  createTimezoneDisplayStore,
  overrideIn,
} from "@/lib/stores/timezone-display-store";
import {
  type TimezoneDisplayState,
  overrideIsStale,
  pairKey,
  profileZoneOf,
  resolveTimezoneDisplay,
} from "@/lib/timezone-display";
import { getBrowserTimezone } from "@/lib/timezone-utils";
import { type Option, None, Some } from "@/types/option";

export interface TimezoneDisplayContextValue extends TimezoneDisplayState {
  /** Show times in the browser's zone on this device. */
  showBrowserZone: () => void;
  /** Show times in the profile's zone again. */
  showProfileZone: () => void;
  /** The profile and browser pairs this person has already answered for. */
  answered: readonly string[];
  /** Remember that the current pair has been answered. */
  markAnswered: () => void;
}

export const TimezoneDisplayContext = createContext<Option<TimezoneDisplayContextValue>>(None);

const CLOCK_MS = 60_000;

export function TimezoneDisplayProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createTimezoneDisplayStore());
  const { userId, userSession } = useAuthStore((state) => ({
    userId: state.userId,
    userSession: state.userSession,
  }));
  const byUser = useStore(store, (state) => state.byUser);
  const detectedZone = useBrowserTimezone();
  const now = useNow(CLOCK_MS);

  // Until the session is this user's, the profile is unknown and the override must not be judged.
  const sessionLoaded = Boolean(userId) && userSession?.id === userId;
  const profile = profileZoneOf(userSession?.id, userSession?.timezone, getBrowserTimezone());
  const browser = sessionLoaded ? detectedZone : None;
  const override = sessionLoaded ? overrideIn(byUser, userId) : None;
  const answered = answeredIn(byUser, userId);

  const inputs = { profile, browser, override, now };
  const { displayZone, profileZone, browserZone, differ, overrideActive } = resolveTimezoneDisplay(inputs);
  const stale = overrideIsStale(inputs);

  useEffect(() => {
    if (stale) store.getState().clearOverride(userId);
  }, [stale, store, userId]);

  // Another tab changed the choice.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === TIMEZONE_DISPLAY_STORAGE_KEY) void store.persist.rehydrate();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [store]);

  const markAnswered = useCallback(() => {
    if (!sessionLoaded || browserZone.none) return;
    store.getState().markAnswered(userId, pairKey(profileZone, browserZone.val));
  }, [store, sessionLoaded, userId, profileZone, browserZone]);

  const showBrowserZone = useCallback(() => {
    if (!sessionLoaded || browserZone.none) return;
    // Kept as the pair, so a new profile zone or a move ends it.
    store.getState().setOverride(userId, pairKey(profileZone, browserZone.val));
    markAnswered();
  }, [store, sessionLoaded, userId, profileZone, browserZone, markAnswered]);

  const showProfileZone = useCallback(() => {
    if (!sessionLoaded) return;
    store.getState().clearOverride(userId);
    markAnswered();
  }, [store, sessionLoaded, userId, markAnswered]);

  // Built from the fields, not the clock, so a minute tick alone re-renders no consumer.
  const value = useMemo(
    () =>
      Some({
        displayZone,
        profileZone,
        browserZone,
        differ,
        overrideActive,
        answered,
        showBrowserZone,
        showProfileZone,
        markAnswered,
      }),
    [
      displayZone,
      profileZone,
      browserZone,
      differ,
      overrideActive,
      answered,
      showBrowserZone,
      showProfileZone,
      markAnswered,
    ]
  );

  return <TimezoneDisplayContext.Provider value={value}>{children}</TimezoneDisplayContext.Provider>;
}
