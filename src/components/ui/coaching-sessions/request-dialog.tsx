"use client";

import type { ReactNode } from "react";
import type { DateTime } from "ts-luxon";
import { Button } from "@/components/ui/button";
import { BusyList } from "@/components/ui/new-session/busy-note";
import { MonthGrid } from "@/components/ui/new-session/month-grid";
import { PersonCalendarLine } from "@/components/ui/new-session/person-calendar-line";
import { TimeField } from "@/components/ui/new-session/time-field";
import { Spinner } from "@/components/ui/spinner";
import { flatRail, StepDialog, StepDialogHeight, StepDialogVariant } from "@/components/ui/step-dialog";
import { MODAL_DESKTOP_QUERY } from "@/lib/breakpoints";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { type RequestDialogInput, useRequestDialog } from "@/lib/hooks/use-request-dialog";
import { REQUEST_NOTE_LIMIT } from "@/lib/request-sending";
import { pickedTimeSummary } from "@/lib/sheet-summary";
import type { CalendarState } from "@/lib/person-calendar";
import type { BusySession } from "@/lib/scheduling";
import { calendarLine } from "@/lib/scheduling-copy";
import { formatWeekdayDate } from "@/lib/utils/date";
import { None, type Option, Some, unwrapOr } from "@/types/option";
import { RequestNoteField } from "./request-note-field";

export interface RequestDialogProps extends RequestDialogInput {
  title: string;
  /** The line under the title. */
  summary: string;
  aboveCalendar?: ReactNode;
  /** It takes another dialog's place. */
  swappedIn?: boolean;
  submitting: boolean;
  onClose: () => void;
  /** Focus returns to whatever had it, unless this handles it. */
  onCloseAutoFocus?: (event: Event) => void;
}

/** Asks the coach for a day and time. The caller sends it. */
export function RequestDialog(props: RequestDialogProps) {
  const { title, summary, aboveCalendar, swappedIn, submitting, onClose, onCloseAutoFocus, ...input } = props;
  const model = useRequestDialog(input);
  const desktop = unwrapOr(useMediaQuery(MODAL_DESKTOP_QUERY), false);
  return (
    <StepDialog
      open
      onClose={() => {
        if (!submitting) onClose();
      }}
      onCloseAutoFocus={onCloseAutoFocus}
      title={title}
      swappedIn={swappedIn}
      height={StepDialogHeight.Tall}
      variant={StepDialogVariant.Single}
      railHeader={<p className="text-sm tabular-nums text-muted-foreground">{summary}</p>}
      rail={flatRail([])}
      sheetSummary={pickedTimeSummary({ day: model.day, start: model.picked })}
      stepTitle="When"
      lead={{ kind: "none" }}
      position={{ index: 1, total: 1 }}
      onPrev={None}
      onNext={None}
    >
      <div className="flex min-h-full flex-col gap-6">
        <div className="grid grid-cols-1 gap-7 modal:grid-cols-[minmax(0,1fr)_220px]">
          <div className="flex flex-col gap-4">
            {aboveCalendar}
            <MonthGrid
              month={model.month}
              today={model.today}
              selected={model.day}
              busyOn={model.busyOn}
              tooltips={desktop}
              onSelect={model.onSelectDay}
              onMonthChange={model.onMonthChange}
            />
            {model.upcomingDay.some && (
              <CoachDay
                day={model.upcomingDay.val}
                calendar={model.coachDay}
                busy={model.dayBusy}
                coachFirstName={input.coachFirstName}
              />
            )}
          </div>
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <TimeField suggestions={model.suggestions} value={model.time} onChange={model.onTimeChange} />
              <PersonCalendarLine line={model.line} />
            </div>
            <RequestNoteField
              label="Note (optional)"
              value={model.note}
              maxLength={REQUEST_NOTE_LIMIT}
              onChange={model.onNoteChange}
            />
          </div>
        </div>
        <SendFooter
          hint={model.hint}
          checking={model.checking}
          submitting={submitting}
          size={desktop ? "lg" : "xl"}
          onSend={model.send}
        />
      </div>
    </StepDialog>
  );
}

interface CoachDayProps {
  day: DateTime;
  calendar: CalendarState;
  busy: BusySession[];
  coachFirstName: string;
}

function CoachDay({ day, calendar, busy, coachFirstName }: CoachDayProps) {
  if (busy.length > 0) {
    return (
      <div className="text-xs">
        <BusyList heading={`${coachFirstName}'s busy times on ${formatWeekdayDate(day)}`} sessions={busy} />
      </div>
    );
  }
  // Never "free": only sessions booked in this app are known.
  const line =
    calendar.kind === "known"
      ? Some(`Nothing booked for ${coachFirstName} on ${formatWeekdayDate(day)}.`)
      : calendarLine(calendar, coachFirstName);
  return line.some && <p className="text-xs text-muted-foreground">{line.val}</p>;
}

interface SendFooterProps {
  hint: Option<string>;
  /** The coach's calendar is still being read. */
  checking: boolean;
  submitting: boolean;
  size: "lg" | "xl";
  onSend: () => void;
}

/** The Single variant has no footer of its own, so this one sticks to the bottom of the body. */
function SendFooter({ hint, checking, submitting, size, onSend }: SendFooterProps) {
  return (
    <div className="sticky -bottom-6 -mx-4 -mb-6 mt-auto border-t border-hairline bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 modal:bottom-0 modal:mx-0 modal:mb-0 modal:border-t-0 modal:bg-well modal:px-0 modal:pb-0 modal:pt-4">
      {hint.some ? (
        <p className="flex min-h-12 items-center text-[13px] text-muted-foreground modal:min-h-11">{hint.val}</p>
      ) : (
        <Button size={size} disabled={checking || submitting} onClick={onSend} className="w-full modal:w-auto">
          {submitting && <Spinner aria-hidden />}
          Send request
        </Button>
      )}
    </div>
  );
}
