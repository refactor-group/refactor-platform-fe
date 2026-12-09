"use client";

import { type ReactNode, createContext, useContext, useState } from "react";
import { useStore } from "zustand";
import {
  type YourTasksDialogStore,
  createYourTasksDialogStore,
} from "@/lib/stores/your-tasks-dialog-store";

export type YourTasksDialogStoreApi = ReturnType<typeof createYourTasksDialogStore>;

export const YourTasksDialogStoreContext = createContext<YourTasksDialogStoreApi | undefined>(undefined);

export const YourTasksDialogStoreProvider = ({ children }: { children: ReactNode }) => {
  const [store] = useState(() => createYourTasksDialogStore());
  return <YourTasksDialogStoreContext.Provider value={store}>{children}</YourTasksDialogStoreContext.Provider>;
};

export const useYourTasksDialogStore = <T,>(selector: (store: YourTasksDialogStore) => T): T => {
  const ctx = useContext(YourTasksDialogStoreContext);
  if (!ctx) {
    throw new Error("useYourTasksDialogStore must be used within YourTasksDialogStoreProvider");
  }
  return useStore(ctx, selector);
};
