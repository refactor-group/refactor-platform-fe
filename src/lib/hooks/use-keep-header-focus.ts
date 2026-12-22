"use client";

import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useSessionHeaderMenuRef } from "@/lib/contexts/session-header-menu-context";

type ButtonRef = RefObject<HTMLButtonElement | null>;

export const nothingFocused = () => document.activeElement === null || document.activeElement === document.body;

const focus = (ref: ButtonRef) => ref.current?.focus();

/** Focuses a session header button, or ⋯ once it's gone. */
export function useFocusHeaderButton(button: ButtonRef): () => void {
  const menu = useSessionHeaderMenuRef();
  return useCallback(() => focus(button.current ? button : menu), [button, menu]);
}

/**
 * Disabling or removing the focused button drops focus to the page; this puts it back, or on ⋯ once it's gone.
 * Call it where the button mounts, and call what it returns before `busy` disables the button.
 */
export function useKeepHeaderFocus(button: ButtonRef, busy: boolean): () => void {
  const menu = useSessionHeaderMenuRef();
  const held = useRef(false);

  useEffect(() => {
    if (busy || !held.current) return;
    held.current = false;
    if (nothingFocused()) focus(button);
  }, [busy, button]);

  useLayoutEffect(() => {
    const removed = button.current;
    return () => {
      const lost = document.activeElement === removed || (held.current && nothingFocused());
      if (lost) focus(menu);
    };
  }, [button, menu]);

  return () => {
    held.current = document.activeElement === button.current;
  };
}
