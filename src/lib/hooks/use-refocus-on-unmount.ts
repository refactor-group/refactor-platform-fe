import { type RefObject, useLayoutEffect } from "react";

/** When a focused button goes away, calls `refocus` so focus doesn't fall to the page. `refocus` must be stable. */
export function useRefocusOnUnmount(button: RefObject<HTMLButtonElement | null>, refocus: () => void): void {
  useLayoutEffect(() => {
    const element = button.current;
    return () => {
      if (element && document.activeElement === element) refocus();
    };
  }, [button, refocus]);
}
