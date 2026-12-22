"use client";

import { useParams } from "next/navigation";
import type { SWRConfiguration } from "swr";
import { useCoachingSession } from "@/lib/api/coaching-sessions";
import { Id } from "@/types/general";
import type { CoachingSession } from "@/types/coaching-session";
import type { EntityApiError } from "@/types/general";
import { None, type Option } from "@/types/option";

/**
 * Result type for the useCurrentCoachingSession hook.
 */
export interface UseCurrentCoachingSessionResult {
  /** Current coaching session ID from URL path parameter */
  currentCoachingSessionId: string | null;
  /** Full coaching session data from SWR (null if no ID in URL) */
  currentCoachingSession: CoachingSession | null;
  /** The session once fetched, kept after a failed refetch (e.g. a 410 after a cancel). */
  loadedCoachingSession: Option<CoachingSession>;
  /** Loading state from SWR */
  isLoading: boolean;
  /** Error state from SWR */
  isError: EntityApiError | false;
  /** Function to refresh/revalidate the session data */
  refresh: () => Promise<CoachingSession | undefined>;
}

/**
 * Hook that gets the current coaching session ID from URL path parameters
 * and fetches the full coaching session data using SWR.
 *
 * URL structure: /coaching-sessions/[id]
 *
 * @param options SWR options for the session read
 * @returns Object containing current session ID, full session data, loading state, and error state
 */
export const useCurrentCoachingSession = (options?: SWRConfiguration): UseCurrentCoachingSessionResult => {
  const params = useParams();
  
  // Extract coaching session ID from URL path params (/coaching-sessions/123)
  const currentCoachingSessionId = params.id as Id | undefined;

  // Fetch coaching session data using SWR (only if ID exists)
  const { coachingSession, loadedCoachingSession, isLoading, isError, refresh } = useCoachingSession(currentCoachingSessionId || "", options);

  const hasSessionId = !!currentCoachingSessionId;

  return {
    // Current coaching session ID from URL
    currentCoachingSessionId: currentCoachingSessionId || null,
    
    // Full coaching session data from SWR (null if no ID)
    currentCoachingSession: hasSessionId ? coachingSession : null,
    loadedCoachingSession: hasSessionId ? loadedCoachingSession : None,
    
    // Loading and error states from SWR
    isLoading: hasSessionId ? isLoading : false,
    isError: hasSessionId ? isError : false,
    
    // Actions
    refresh,
  };
};