import { useEffect, useEffectEvent, useRef } from "react";

/** Calls `onClose` once each time a dialog goes from open to closed. */
export function useOnClose(isOpen: boolean, onClose: () => void): void {
  const wasOpen = useRef(isOpen);
  const closed = useEffectEvent(onClose);
  useEffect(() => {
    if (wasOpen.current && !isOpen) closed();
    wasOpen.current = isOpen;
  }, [isOpen]);
}
