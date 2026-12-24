"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { DateTime } from "ts-luxon";
import { Button } from "@/components/ui/button";
import { LabeledSelect } from "@/components/ui/labeled-select";
import { earliestRequestStart, type RequestableCoach, sessionRequestHint } from "@/lib/coaching-session-request";
import { type CalendarMonths, usePersonBusyTimes } from "@/lib/hooks/use-person-busy-times";
import { useUserTimezone } from "@/lib/hooks/use-user-timezone";
import { useWorkingHours } from "@/lib/hooks/use-working-hours";
import { requestTimeText } from "@/lib/move-request";
import { participantName } from "@/lib/participants";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import { countOf, type Id } from "@/types/general";
import { type Option, None, Some, unwrapOr } from "@/types/option";
import { RequestDialog, type RequestDialogProps } from "./request-dialog";

interface SessionRequestDialogProps extends Pick<RequestDialogProps, "existing" | "submitting" | "onSend" | "onClose" | "onCloseAutoFocus"> {
  /** Everyone the viewer can ask. */
  coaches: RequestableCoach[];
  chosen: RequestableCoach;
  onCoachChange: (relationshipId: Id) => void;
  /** Returns to choosing who the session is with. */
  onBack: Option<() => void>;
  /** The day it was opened from. */
  day: Option<DateTime>;
  /** The viewer's open request to the chosen coach. */
  replaces: Option<CoachingSessionRequest>;
}

/** Asks a coach for a new session. The caller sends it. */
export function SessionRequestDialog(props: SessionRequestDialogProps) {
  const { coaches, chosen, onCoachChange, onBack, day, replaces, existing, ...rest } = props;
  const { coach, minutes, noticeHours } = chosen;
  const timezone = useUserTimezone();
  const hours = useWorkingHours();
  const now = DateTime.now().setZone(timezone);
  const earliest = earliestRequestStart(noticeHours, now);
  const [months, setMonths] = useState<CalendarMonths>(() => {
    const start = existing.some ? existing.val.start : unwrapOr(day, earliest);
    const month = start.startOf("month");
    return { shown: month, picked: month };
  });
  const calendar = usePersonBusyTimes(Some({ userId: coach.id, exceptSessionId: None }), Some(months), now);
  return (
    <RequestDialog
      {...rest}
      calendar={calendar}
      exceptSessionId={None}
      title="Schedule a session"
      swappedIn={onBack.some}
      summary={`${countOf(minutes, "minute")} with ${participantName(coach)}`}
      aboveCalendar={
        <>
          {onBack.some && (
            <Button
              variant="tertiary"
              size="sm"
              className="-ml-3.5 self-start"
              disabled={rest.submitting}
              onClick={onBack.val}
            >
              <ArrowLeft aria-hidden />
              Choose someone else
            </Button>
          )}
          {coaches.length > 1 && (
            <LabeledSelect
              label="Coach"
              options={coaches.map((c) => ({ id: c.relationshipId, name: participantName(c.coach) }))}
              selectedId={chosen.relationshipId}
              disabled={rest.submitting}
              onChange={onCoachChange}
            />
          )}
          {replaces.some && (
            <p className="text-sm text-muted-foreground">
              This replaces your request for {requestTimeText(replaces.val.requested_start, timezone)}.
            </p>
          )}
        </>
      }
      coachFirstName={coach.first_name}
      minutes={minutes}
      hours={hours}
      initialMonth={months.shown}
      initialDay={day}
      usual={None}
      earliest={earliest}
      existing={existing}
      hintFor={(picked) => sessionRequestHint(picked, noticeHours, now)}
      onMonthChange={(shown) => setMonths((current) => ({ ...current, shown }))}
      onDayChange={(picked) => setMonths((current) => ({ ...current, picked: picked.startOf("month") }))}
    />
  );
}
