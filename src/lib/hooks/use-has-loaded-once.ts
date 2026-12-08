import { useWasEverTrue } from "@/lib/hooks/use-was-ever-true";

/** True once the request has finished loading at least once while active; later refetches don't reset it. */
export function useHasLoadedOnce(active: boolean, isLoading: boolean): boolean {
  return useWasEverTrue(active && !isLoading);
}
