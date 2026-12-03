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

function wrapsSame<T>(a: Option<T>, b: Option<T>): boolean {
  return a.some ? b.some && a.val === b.val : b.none;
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
  const tick = useNow(TICK_MS);
  const [arrival, setArrival] = useState<Option<Arrival>>(None);
  // Callers pass a fresh Some each render; keep one while it wraps the same session.
  const [stableSession, setStableSession] = useState(session);

  // Adjusted during render so the first render after load already has the arrival.
  if (session.some && (arrival.none || arrival.val.sessionId !== session.val.id)) {
    setArrival(Some({ sessionId: session.val.id, at: DateTime.now() }));
  }
  if (!wrapsSame(stableSession, session)) setStableSession(session);

  const value = useMemo(() => {
    // The last tick can predate the arrival by up to a tick.
    const now = arrival.some && arrival.val.at > tick ? arrival.val.at : tick;
    return Some({ state: computeState(stableSession, arrival, isCancelled, now), now });
  }, [stableSession, arrival, isCancelled, tick]);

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
