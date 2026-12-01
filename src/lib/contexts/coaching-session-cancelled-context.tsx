"use client";

import { createContext, useContext } from "react";

/** True once the open coaching session is cancelled: every input on its page goes read-only. */
export const CoachingSessionCancelledContext = createContext(false);

export const useIsCoachingSessionCancelled = (): boolean =>
  useContext(CoachingSessionCancelledContext);
