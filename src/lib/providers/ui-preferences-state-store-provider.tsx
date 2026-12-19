"use client";

import { type ReactNode, createContext, useCallback, useContext, useState, useSyncExternalStore } from "react";
import { useStore } from "zustand";

import {
  type UiPreferencesStore,
  createUiPreferencesStore,
} from "@/lib/stores/ui-preferences-state-store";

export type UiPreferencesStoreApi = ReturnType<typeof createUiPreferencesStore>;

export const UiPreferencesStoreContext = createContext<
  UiPreferencesStoreApi | undefined
>(undefined);

export interface UiPreferencesStoreProviderProps {
  children: ReactNode;
}

export const UiPreferencesStoreProvider = ({
  children,
}: UiPreferencesStoreProviderProps) => {
  const [store] = useState(() => createUiPreferencesStore());

  return (
    <UiPreferencesStoreContext.Provider value={store}>
      {children}
    </UiPreferencesStoreContext.Provider>
  );
};

const useUiPreferencesStoreApi = (): UiPreferencesStoreApi => {
  const ctx = useContext(UiPreferencesStoreContext);

  if (!ctx) {
    throw new Error(
      "useUiPreferencesStore must be used within UiPreferencesStoreProvider"
    );
  }

  return ctx;
};

export const useUiPreferencesStore = <T,>(
  selector: (store: UiPreferencesStore) => T
): T => useStore(useUiPreferencesStoreApi(), selector);

/** Whether the stored preferences have loaded; false on the server and during hydration. */
export const useUiPreferencesHydrated = (): boolean => {
  const store = useUiPreferencesStoreApi();
  const subscribe = useCallback(
    (onChange: () => void) => store.persist.onFinishHydration(onChange),
    [store]
  );
  return useSyncExternalStore(subscribe, () => store.persist.hasHydrated(), () => false);
};
