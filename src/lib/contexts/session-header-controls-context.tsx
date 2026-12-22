"use client";

import { createContext, type ReactNode, type RefObject, useContext, useState } from "react";

type ButtonRef = RefObject<HTMLButtonElement | null>;

interface SessionHeaderControls {
  /** The ⋯ button. */
  menu: ButtonRef;
  /** The move request's mark, while there is one. */
  mark: ButtonRef;
  /** Opens the menu's request dialog from the mark. */
  requestNewTime: RefObject<() => void>;
  focusMenu: () => void;
  /** Focuses the mark, or ⋯ once it's gone. */
  focusMark: () => void;
}

function createControls(): SessionHeaderControls {
  const menu: ButtonRef = { current: null };
  const mark: ButtonRef = { current: null };
  const focusMenu = () => menu.current?.focus();
  return {
    menu,
    mark,
    requestNewTime: { current: () => {} },
    focusMenu,
    focusMark: () => (mark.current ? mark.current.focus() : focusMenu()),
  };
}

const SessionHeaderControlsContext = createContext(createControls());

/** Lets the session header's controls open and focus each other. */
export function SessionHeaderControlsProvider({ children }: { children: ReactNode }) {
  const [controls] = useState(createControls);
  return <SessionHeaderControlsContext.Provider value={controls}>{children}</SessionHeaderControlsContext.Provider>;
}

export const useSessionHeaderControls = (): SessionHeaderControls => useContext(SessionHeaderControlsContext);
