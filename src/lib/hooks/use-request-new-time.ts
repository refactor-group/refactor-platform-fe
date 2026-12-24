"use client";

import { type ComponentProps, useState } from "react";
import type { DateTime } from "ts-luxon";
import type { MoveRequestDialog } from "@/components/ui/coaching-sessions/move-request-dialog";
import { MoveRequestApi } from "@/lib/api/move-requests";
import { type CalendarMonths, usePersonBusyTimes } from "@/lib/hooks/use-person-busy-times";
import { useCurrentCoachingRelationship } from "@/lib/hooks/use-current-coaching-relationship";
import { useCurrentCoachingSession } from "@/lib/hooks/use-current-coaching-session";
import { draftOf, type RequestDraft } from "@/lib/hooks/use-request-dialog";
import { useSendMoveRequest } from "@/lib/hooks/use-send-move-request";
import { useRefreshBusyTimes } from "@/lib/hooks/use-sse-cache-invalidation";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useWorkingHours } from "@/lib/hooks/use-working-hours";
import { headerRequest } from "@/lib/move-request";
import { otherParticipantOf, participantName } from "@/lib/participants";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { RequestAction } from "@/lib/request-sending";
import { sessionStartIn, toSessionDate } from "@/lib/session-window";
import { toast } from "@/lib/toast";
import type { CoachingRelationshipWithUserNames } from "@/types/coaching-relationship";
import type { CoachingSession } from "@/types/coaching-session";
import { MoveRequestFailure, type NewMoveRequest } from "@/types/move-request";
import { type Option, None, Some } from "@/types/option";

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
  existing: Option<RequestDraft>;
}

function openedFor(session: CoachingSession, existing: Option<RequestDraft>, zone: string): OpenDialog {
  const start = existing.some ? existing.val.start.setZone(zone) : sessionStartIn(session.date, zone);
  const month = start.startOf("month");
  return { shown: month, picked: month, existing };
}

function requestBody({ start, note }: RequestDraft): NewMoveRequest {
  return { requested_start: toSessionDate(start), ...(note.some && { note: note.val }) };
}

/** The coachee's Request a new time dialog: its busy times, and sending what it asks for. */
export function useRequestNewTime({ session, relationship, now, isCancelled }: RequestNewTimeInput): RequestNewTime {
  const userId = useAuthStore((s) => s.userId);
  const zone = useUserTimezone();
  const hours = useWorkingHours();
  const [open, setOpen] = useState<Option<OpenDialog>>(None);
  const [sent, setSent] = useState<Option<RequestDraft>>(None);
  const coach = otherParticipantOf(relationship, userId);
  const calendar = usePersonBusyTimes(Some({ userId: coach.id, exceptSessionId: Some(session.id) }), open, now);
  const close = () => setOpen(None);
  const { refresh: refreshSession } = useCurrentCoachingSession();
  const { refresh: refreshRelationship } = useCurrentCoachingRelationship();
  const refreshBusyTimes = useRefreshBusyTimes();
  const { sending, send } = useSendMoveRequest({
    nameOf: () => Some(participantName(coach)),
    refresh: refreshSession,
    onClose: close,
    onRefused: (reason) => {
      if (reason === MoveRequestFailure.InsideNoticePeriod) void refreshRelationship();
      if (reason === MoveRequestFailure.CoachBusy) void refreshBusyTimes();
    },
  });

  const showMonths = (months: Partial<CalendarMonths>) =>
    setOpen((current) => (current.some ? Some({ ...current.val, ...months }) : None));

  return {
    request: () => {
      const current = headerRequest({ session, relationship, userId, now, isCancelled });
      const pending = current.some && current.val.kind === "waiting" ? Some(draftOf(current.val.request, zone)) : None;
      // Until the refetch lands, the session still holds the request the last one replaced.
      setOpen(Some(openedFor(session, sending.some && sent.some ? sent : pending, zone)));
    },
    dialog: open.some
      ? Some({
          calendar,
          exceptSessionId: Some(session.id),
          start: sessionStartIn(session.date, zone),
          minutes: session.duration_minutes,
          coachFirstName: coach.first_name,
          hours,
          existing: open.val.existing,
          submitting: sending.some,
          onMonthChange: (shown) => showMonths({ shown }),
          onDayChange: (day) => showMonths({ picked: day.startOf("month") }),
          onSend: (draft) => {
            setSent(Some(draft));
            send(
              RequestAction.Create,
              () => MoveRequestApi.create(session.id, requestBody(draft)),
              () => toast.success("Request sent")
            );
          },
          onClose: close,
        })
      : None,
  };
}
