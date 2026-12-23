import type { DateTime } from "ts-luxon";
import { earliestRequestStart } from "@/lib/coaching-session-request";
import { dayEnd } from "@/lib/scheduling";
import { type Option, None, Some } from "@/types/option";

export enum EmptyDayOfferKind {
  Schedule = "schedule",
  Request = "request",
}

/** What the week grid's empty days open. */
export interface EmptyDayOffer {
  kind: EmptyDayOfferKind;
  /** A day over by then has no time left to pick. */
  from: DateTime;
  onPick: (day: DateTime) => void;
}

/** How the week panel lets someone ask a coach for a session. */
export interface SessionRequestOffer {
  onRequest: (day: Option<DateTime>) => void;
  /** The shortest notice any of their coaches needs. */
  noticeHours: number;
  /** They schedule for nobody here, so empty days ask too. */
  onEmptyDays: boolean;
}

interface EmptyDayOfferInput {
  isScheduler: boolean;
  onSchedule: (day: Option<DateTime>) => void;
  request: Option<SessionRequestOffer>;
  now: DateTime;
}

export function emptyDayOffer({ isScheduler, onSchedule, request, now }: EmptyDayOfferInput): Option<EmptyDayOffer> {
  if (request.some && request.val.onEmptyDays) {
    const { noticeHours, onRequest } = request.val;
    return Some({
      kind: EmptyDayOfferKind.Request,
      from: earliestRequestStart(noticeHours, now),
      onPick: (day) => onRequest(Some(day)),
    });
  }
  return isScheduler
    ? Some({ kind: EmptyDayOfferKind.Schedule, from: now, onPick: (day) => onSchedule(Some(day)) })
    : None;
}

export function offerOn(day: DateTime, offer: Option<EmptyDayOffer>): Option<EmptyDayOffer> {
  return offer.some && dayEnd(day) > offer.val.from ? offer : None;
}
