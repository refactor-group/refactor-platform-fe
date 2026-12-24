"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ResultAsync, okAsync } from "neverthrow";
import { useSWRConfig } from "swr";
import type { DateTime } from "ts-luxon";
import {
  type OtherMove,
  otherMoveFailedMessage,
  rescheduledMessage,
  scheduledMessage,
  seriesUpdatedMessage,
  updatedMessage,
} from "@/components/ui/dashboard/session-change-message";
import { CoachingSessionApi } from "@/lib/api/coaching-sessions";
import { CoachingSessionSeriesApi } from "@/lib/api/coaching-session-series";
import { SessionWrite, sessionWriteFailure } from "@/lib/api/coaching-session-errors";
import { revalidateEndpointCaches, useRefreshCoachingSessions } from "@/lib/hooks/use-sse-cache-invalidation";
import { type StoredEnd, followingPayload } from "@/lib/move-draft";
import { seriesPayload, sessionPayload } from "@/lib/schedule-draft";
import { NO_LONGER_OPEN } from "@/lib/move-request";
import { writeSessionMove } from "@/lib/session-move";
import type { RepeatChoice } from "@/lib/scheduling";
import { toast } from "@/lib/toast";
import { AddBackPurpose } from "@/lib/api/membership-errors";
import { useNotAMemberToast } from "@/lib/hooks/use-not-a-member-toast";
import { notAMemberRefusalOf } from "@/types/membership";
import { siteConfig } from "@/site.config";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { CoachingSessionRequestFailure, coachingSessionRequestFailureOf } from "@/types/coaching-session-request";
import { EntityApiError } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";
import type { Provider } from "@/types/provider";
import type { Frequency, RecurrenceEnd, Weekday } from "@/types/recurrence";

interface OtherSessionMove {
  session: EnrichedCoachingSession;
  personName: string;
  start: DateTime;
}

interface MovePlan {
  session: EnrichedCoachingSession;
  personName: string;
  start: DateTime;
  /** False when only the length or the series rule changed. */
  startMoved: boolean;
  minutes: number;
  moveOther: Option<OtherSessionMove>;
}

/** Everything a submit needs, chosen and valid. */
export type SessionPlan =
  | {
      kind: "schedule";
      relationshipId: Id;
      /** The request for a session this one answers. */
      settles: Option<Id>;
      personName: string;
      start: DateTime;
      minutes: number;
      provider: Option<Provider>;
      repeat: RepeatChoice;
      byWeekdays: Weekday[];
      /** The display zone, where `byWeekdays` were picked. */
      timezone: string;
      /** The profile zone, where the backend reads a rule's weekdays. */
      ruleZone: string;
      moveOther: Option<OtherSessionMove>;
    }
  | ({ kind: "move" } & MovePlan)
  | ({
      kind: "following";
      seriesId: Id;
      frequency: Frequency;
      interval: number;
      byWeekdays: Weekday[];
      end: RecurrenceEnd;
      timezone: string;
      ruleZone: string;
      storedEnd: Option<StoredEnd>;
    } & MovePlan);

/** The request can't be settled any more, so nothing was scheduled. */
const REQUEST_CLOSED: ReadonlySet<CoachingSessionRequestFailure> = new Set([
  CoachingSessionRequestFailure.NotPending,
  CoachingSessionRequestFailure.Invalid,
]);

type MoveOutcome =
  | { kind: "none" }
  | { kind: "moved"; otherMove: OtherMove }
  | { kind: "failed"; personName: string };

function firstWrite(plan: SessionPlan): Promise<unknown> {
  switch (plan.kind) {
    case "schedule": {
      const { repeat } = plan;
      const settles = plan.settles.some && { coaching_session_request_id: plan.settles.val };
      if (repeat.kind === "none") return CoachingSessionApi.create({ ...sessionPayload(plan), ...settles });
      const { frequency, interval, end } = repeat;
      return CoachingSessionSeriesApi.create(
        { ...seriesPayload({ ...plan, frequency, interval, end }), ...settles },
        plan.timezone
      );
    }
    case "move":
      return writeSessionMove(plan.session.id, plan.start, plan.minutes);
    case "following":
      return CoachingSessionSeriesApi.reschedule(
        plan.seriesId,
        followingPayload({ ...plan, sessionId: plan.session.id }),
        plan.timezone
      );
    default: {
      const _exhaustive: never = plan;
      throw new Error(`Unhandled session plan: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function writeKind(plan: SessionPlan): SessionWrite {
  switch (plan.kind) {
    case "schedule":
      return plan.repeat.kind === "repeat" ? SessionWrite.CreateSeries : SessionWrite.Create;
    case "move":
      return SessionWrite.Update;
    case "following":
      return SessionWrite.RescheduleSeries;
    default: {
      const _exhaustive: never = plan;
      throw new Error(`Unhandled session plan: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function moveOtherWrite(plan: SessionPlan): ResultAsync<MoveOutcome, never> {
  if (plan.moveOther.none) return okAsync({ kind: "none" });
  const { session, personName, start } = plan.moveOther.val;
  return ResultAsync.fromPromise(
    writeSessionMove(session.id, start, session.duration_minutes),
    (error) => error
  )
    .map((): MoveOutcome => ({ kind: "moved", otherMove: { personName, start } }))
    .orElse((error) => {
      console.error("Failed to move the overlapping coaching session:", error);
      return okAsync<MoveOutcome, never>({ kind: "failed", personName });
    });
}

function successMessage(plan: SessionPlan, otherMove: Option<OtherMove>): string {
  const { personName, start } = plan;
  switch (plan.kind) {
    case "schedule":
      return scheduledMessage({ personName, start, minutes: plan.minutes, repeat: plan.repeat, otherMove });
    case "move":
      return plan.startMoved
        ? rescheduledMessage({ personName, start, following: false, otherMove })
        : updatedMessage({ personName, start, minutes: plan.minutes, otherMove });
    case "following": {
      if (plan.startMoved) return rescheduledMessage({ personName, start, following: true, otherMove });
      const { frequency, interval, end } = plan;
      const repeat: RepeatChoice = { kind: "repeat", frequency, interval, end };
      return seriesUpdatedMessage({ personName, repeat, otherMove });
    }
    default: {
      const _exhaustive: never = plan;
      throw new Error(`Unhandled session plan: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

function confirmWritten(plan: SessionPlan, moved: MoveOutcome) {
  toast.success(successMessage(plan, moved.kind === "moved" ? Some(moved.otherMove) : None));
  if (moved.kind === "failed") toast.error(otherMoveFailedMessage(moved.personName));
}

export interface ScheduleSubmit {
  submitting: boolean;
  submit: (plan: SessionPlan) => void;
}

export function useScheduleSubmit(onClose: () => void): ScheduleSubmit {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const refreshCoachingSessions = useRefreshCoachingSessions();
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const showNotAMember = useNotAMemberToast();

  const onFailed = (plan: SessionPlan, error: unknown) => {
    const notAMember = notAMemberRefusalOf(error);
    if (notAMember.some) {
      showNotAMember(notAMember.val, AddBackPurpose.ScheduleSessions, () => Some(plan.personName));
      onClose();
      return;
    }
    const logMessage = `Failed to ${plan.kind === "schedule" ? "schedule" : "reschedule"} coaching session:`;
    const reason = coachingSessionRequestFailureOf(error);
    if (REQUEST_CLOSED.has(reason)) {
      console.error(logMessage, reason);
      toast.error(NO_LONGER_OPEN);
      refreshCoachingSessions();
      onClose();
      return;
    }
    const failure = sessionWriteFailure(error, writeKind(plan));
    // An API error holds the payload.
    const logged = error instanceof EntityApiError ? error.message : error;
    switch (failure.kind) {
      case "reconnect":
        toast.error(failure.message);
        router.push("/settings/integrations");
        onClose();
        break;
      case "toast":
        toast.error(failure.message);
        console.error(logMessage, logged);
        break;
      case "unexpected":
        console.error(logMessage, logged);
        break;
      default: {
        const _exhaustive: never = failure;
        throw new Error(`Unhandled session write failure: ${JSON.stringify(_exhaustive)}`);
      }
    }
  };

  const submit = (plan: SessionPlan) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    void ResultAsync.fromPromise(firstWrite(plan), (error) => error)
      .andThen(() => moveOtherWrite(plan))
      .match(
        (moved) => {
          refreshCoachingSessions();
          // A reschedule can split the series under a new id.
          if (plan.kind === "following") {
            void revalidateEndpointCaches(mutate, siteConfig.env.backendServiceURL, "/coaching_session_series");
          }
          confirmWritten(plan, moved);
          onClose();
        },
        (error) => {
          inFlight.current = false;
          setSubmitting(false);
          onFailed(plan, error);
        }
      );
  };

  return { submitting, submit };
}
