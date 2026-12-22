"use client";

import { type ComponentProps, useRef, useState } from "react";
import type { DateTime } from "ts-luxon";
import type { MoveRequestDialog } from "@/components/ui/coaching-sessions/move-request-dialog";
import { cancelReasonOf } from "@/lib/api/coaching-session-errors";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { AddBackPurpose } from "@/lib/api/membership-errors";
import { type CalendarMonths, useCoachBusyTimes } from "@/lib/hooks/use-coach-busy-times";
import { useCurrentCoachingRelationship } from "@/lib/hooks/use-current-coaching-relationship";
import { useCurrentCoachingSession } from "@/lib/hooks/use-current-coaching-session";
import type { MoveRequestDraft } from "@/lib/hooks/use-move-request-dialog";
import { useNotAMemberToast } from "@/lib/hooks/use-not-a-member-toast";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useWorkingHours } from "@/lib/hooks/use-working-hours";
import { ownPendingRequest, requestFailedMessage } from "@/lib/move-request";
import { otherParticipantOf, participantName } from "@/lib/participants";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { sessionStartIn, toSessionDate } from "@/lib/session-window";
import { toast } from "@/lib/toast";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSession } from "@/types/coaching-session";
import { notAMemberRefusalOf } from "@/types/membership";
import { type MoveRequest, MoveRequestFailure, moveRequestFailureOf, type NewMoveRequest } from "@/types/move-request";
import { type Option, None, Some } from "@/types/option";
import type { Participant } from "@/types/participant";

interface RequestNewTimeInput {
  session: CoachingSession;
  relationship: CoachingRelationshipWithUserNames;
  now: DateTime;
  isCancelled: boolean;
}

export interface RequestNewTime {
  request: () => void;
  /** None while it's closed. */
  dialog: Option<Omit<ComponentProps<typeof MoveRequestDialog>, "onCloseAutoFocus">>;
}

interface OpenDialog extends CalendarMonths {
  existing: Option<MoveRequestDraft>;
}

function openedFor(session: CoachingSession, pending: Option<MoveRequest>, zone: string): OpenDialog {
  const start = sessionStartIn(pending.some ? pending.val.requested_start : session.date, zone);
  const month = start.startOf("month");
  return { shown: month, picked: month, existing: pending.some ? Some({ start, note: pending.val.note }) : None };
}

function requestBody({ start, note }: MoveRequestDraft): NewMoveRequest {
  return { requested_start: toSessionDate(start), ...(note.some && { note: note.val }) };
}

interface SendRequest {
  submitting: boolean;
  send: (draft: MoveRequestDraft) => void;
}

function useSendRequest(session: CoachingSession, coach: Participant, onClose: () => void): SendRequest {
  const { refresh: refreshSession } = useCurrentCoachingSession();
  const { refresh: refreshRelationship } = useCurrentCoachingRelationship();
  const showNotAMember = useNotAMemberToast();
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  const onFailed = (error: unknown) => {
    const notAMember = notAMemberRefusalOf(error);
    if (notAMember.some) {
      showNotAMember(notAMember.val, AddBackPurpose.ScheduleSessions, () => Some(participantName(coach)));
      return onClose();
    }
    if (cancelReasonOf(error).some) {
      // The refetch answers 410 too, and the page's own banner explains it.
      onClose();
      void refreshSession();
      return;
    }
    const reason = moveRequestFailureOf(error);
    // The error itself holds the note, so only its reason is logged.
    console.error("Failed to request a new time:", reason);
    if (reason === MoveRequestFailure.InsideNoticePeriod) void refreshRelationship();
    toast.error(requestFailedMessage(reason));
    if (reason === MoveRequestFailure.SessionStarted) {
      onClose();
      void refreshSession();
    }
  };

  const send = (draft: MoveRequestDraft) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    void MoveRequestApi.create(session.id, requestBody(draft)).match(
      () => {
        inFlight.current = false;
        setSubmitting(false);
        onClose();
        toast.success("Request sent");
        void refreshSession();
      },
      (error) => {
        inFlight.current = false;
        setSubmitting(false);
        onFailed(error);
      }
    );
  };

  return { submitting, send };
}

/** The coachee's Request a new time dialog: its busy times, and sending what it asks for. */
export function useRequestNewTime({ session, relationship, now, isCancelled }: RequestNewTimeInput): RequestNewTime {
  const userId = useAuthStore((s) => s.userId);
  const zone = useUserTimezone();
  const hours = useWorkingHours();
  const [open, setOpen] = useState<Option<OpenDialog>>(None);
  const calendar = useCoachBusyTimes(session.id, open, now, zone);
  const coach = otherParticipantOf(relationship, userId);
  const close = () => setOpen(None);
  const { submitting, send } = useSendRequest(session, coach, close);

  const showMonths = (months: Partial<CalendarMonths>) =>
    setOpen((current) => (current.some ? Some({ ...current.val, ...months }) : None));

  return {
    request: () => setOpen(Some(openedFor(session, ownPendingRequest({ session, userId, now, isCancelled }), zone))),
    dialog: open.some
      ? Some({
          ...calendar,
          start: sessionStartIn(session.date, zone),
          minutes: session.duration_minutes,
          coachFirstName: coach.first_name,
          hours,
          existing: open.val.existing,
          submitting,
          onMonthChange: (shown) => showMonths({ shown }),
          onDayChange: (day) => showMonths({ picked: day.startOf("month") }),
          onSend: send,
          onClose: close,
        })
      : None,
  };
}
