"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { DateTime } from "ts-luxon";
import { countdownState, type CountdownState } from "@/lib/coaching-session-countdown";
import { useNow } from "@/lib/hooks/use-now";
import type { CoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import { None, Some, type Option } from "@/types/option";

export interface CoachingSessionCountdown {
  state: CountdownState;
  now: DateTime;
}

type Arrival = { sessionId: Id; at: DateTime };

const TICK_MS = 15_000;

const CoachingSessionCountdownContext = createContext<Option<CoachingSessionCountdown>>(None);

function computeState(
  session: Option<CoachingSession>,
  arrival: Option<Arrival>,
  isCancelled: boolean,
  now: DateTime
): CountdownState {
  if (session.none || arrival.none || isCancelled) return { kind: "idle" };
  return countdownState(session.val, arrival.val.at, now);
}

export function CoachingSessionCountdownProvider({
  session,
  isCancelled,
  children,
}: {
  session: Option<CoachingSession>;
  isCancelled: boolean;
  children: ReactNode;
}) {
  const now = useNow(TICK_MS);
  const [arrival, setArrival] = useState<Option<Arrival>>(None);

  // Adjusted during render so the first render after load already has the arrival.
  if (session.some && (arrival.none || arrival.val.sessionId !== session.val.id)) {
    setArrival(Some({ sessionId: session.val.id, at: DateTime.now() }));
  }

  const value = useMemo(
    () => Some({ state: computeState(session, arrival, isCancelled, now), now }),
    [session, arrival, isCancelled, now]
  );

  return (
    <CoachingSessionCountdownContext.Provider value={value}>
      {children}
    </CoachingSessionCountdownContext.Provider>
  );
}

export function useCoachingSessionCountdown(): CoachingSessionCountdown {
  const countdown = useContext(CoachingSessionCountdownContext);
  return countdown.some ? countdown.val : { state: { kind: "idle" }, now: DateTime.now() };
}
