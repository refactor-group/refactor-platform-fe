"use client";

import { createContext, useContext, useRef, type ReactNode, type RefObject } from "react";

const SessionHeaderMenuRefContext = createContext<RefObject<HTMLButtonElement | null>>({ current: null });

/** Shares the ⋯ button within the session header, so a control that removes itself can hand it focus. */
export function SessionHeaderMenuRefProvider({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  return <SessionHeaderMenuRefContext.Provider value={ref}>{children}</SessionHeaderMenuRefContext.Provider>;
}

export const useSessionHeaderMenuRef = (): RefObject<HTMLButtonElement | null> =>
  useContext(SessionHeaderMenuRefContext);
