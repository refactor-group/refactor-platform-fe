"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { DateTime } from "ts-luxon";
import {
  countdownState,
  countdownStateAfterCall,
  type CountdownState,
} from "@/lib/coaching-session-countdown";
import { useNowReading } from "@/lib/hooks/use-now";
import type { CoachingSession } from "@/types/coaching-session";
import type { Id } from "@/types/general";
import { None, Some, type Option } from "@/types/option";

export interface CoachingSessionCountdown {
  state: CountdownState;
  now: DateTime;
}

type Arrival = { sessionId: Id; at: DateTime };

const TICK_MS = 15_000;
// Background tabs still tick about once a minute; a longer gap means the device slept.
const SLEEP_GAP_MINUTES = 5;

const CoachingSessionCountdownContext = createContext<Option<CoachingSessionCountdown>>(None);

function computeState(
  session: Option<CoachingSession>,
  arrival: Option<Arrival>,
  isCancelled: boolean,
  callEndedAt: Option<DateTime>,
  now: DateTime
): CountdownState {
  if (session.none || arrival.none || isCancelled) return { kind: "idle" };
  return callEndedAt.some
    ? countdownStateAfterCall(session.val, arrival.val.at, callEndedAt.val, now)
    : countdownState(session.val, arrival.val.at, now);
}

function wrapsSame<T>(a: Option<T>, b: Option<T>): boolean {
  return a.some ? b.some && a.val === b.val : b.none;
}

export function CoachingSessionCountdownProvider({
  session,
  isCancelled,
  callEndedAt = None,
  children,
}: {
  session: Option<CoachingSession>;
  isCancelled: boolean;
  /** Pass a stable value (memoized): a fresh one re-renders every consumer. */
  callEndedAt?: Option<DateTime>;
  children: ReactNode;
}) {
  const reading = useNowReading(TICK_MS);
  const tick = reading.now;
  const [arrival, setArrival] = useState<Option<Arrival>>(None);
  // Callers pass a fresh Some each render; keep one while it wraps the same session.
  const [stableSession, setStableSession] = useState(session);
  const [seenTick, setSeenTick] = useState(tick);

  if (tick !== seenTick) {
    setSeenTick(tick);
    if (arrival.some && tick.diff(reading.previous).as("minutes") > SLEEP_GAP_MINUTES) {
      setArrival(Some({ sessionId: arrival.val.sessionId, at: tick }));
    }
  }

  // Adjusted during render so the first render after load already has the arrival.
  if (session.some && (arrival.none || arrival.val.sessionId !== session.val.id)) {
    setArrival(Some({ sessionId: session.val.id, at: DateTime.now() }));
  }
  if (!wrapsSame(stableSession, session)) setStableSession(session);

  const value = useMemo(() => {
    // The last tick can predate the arrival by up to a tick.
    const now = arrival.some && arrival.val.at > tick ? arrival.val.at : tick;
    return Some({ state: computeState(stableSession, arrival, isCancelled, callEndedAt, now), now });
  }, [stableSession, arrival, isCancelled, callEndedAt, tick]);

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
