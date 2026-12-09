import { useState } from "react";
import { type Option, None, Some } from "@/types/option";

/** True once the request has finished loading at least once while active in `scope`; later refetches don't reset it, a new scope does. */
export function useHasLoadedOnce(scope: string, active: boolean, isLoading: boolean): boolean {
  const [loadedIn, setLoadedIn] = useState<Option<string>>(None);
  const loadedNow = active && !isLoading;
  const loadedBefore = loadedIn.some && loadedIn.val === scope;
  if (loadedNow && !loadedBefore) setLoadedIn(Some(scope));
  return loadedNow || loadedBefore;
}
