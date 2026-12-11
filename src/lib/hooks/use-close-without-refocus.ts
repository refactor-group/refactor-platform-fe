import { useRef } from "react";

/**
 * For a menu item that moves focus elsewhere (a link to a field on another page): call `leave`
 * from its `onSelect`, and pass `onCloseAutoFocus` to the menu so closing doesn't pull focus
 * back to the trigger. Escape and outside clicks still return it.
 */
export function useCloseWithoutRefocus() {
  const leaving = useRef(false);
  return {
    leave: () => {
      leaving.current = true;
    },
    onCloseAutoFocus: (event: Event) => {
      if (leaving.current) event.preventDefault();
      leaving.current = false;
    },
  };
}
