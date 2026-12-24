"use client";

import type { ReactNode } from "react";
import type { DateTime } from "ts-luxon";
import { Button } from "@/components/ui/button";
import { BusyList } from "@/components/ui/new-session/busy-note";
import { MonthGrid } from "@/components/ui/new-session/month-grid";
import { TimeField } from "@/components/ui/new-session/time-field";
import { Spinner } from "@/components/ui/spinner";
import { flatRail, StepDialog, StepDialogHeight, StepDialogVariant } from "@/components/ui/step-dialog";
import { MODAL_DESKTOP_QUERY } from "@/lib/breakpoints";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { type RequestDialogInput, useRequestDialog } from "@/lib/hooks/use-request-dialog";
import { REQUEST_NOTE_LIMIT } from "@/lib/request-sending";
import { pickedTimeSummary } from "@/lib/sheet-summary";
import type { Availability } from "@/lib/schedule-draft";
import type { BusySession } from "@/lib/scheduling";
import { formatWeekdayDate } from "@/lib/utils/date";
import { None, type Option, unwrapOr } from "@/types/option";
import { RequestNoteField } from "./request-note-field";

export interface RequestDialogProps extends RequestDialogInput {
  title: string;
  /** The line under the title. */
  summary: string;
  aboveCalendar?: ReactNode;
  /** It takes another dialog's place. */
  swappedIn?: boolean;
  coachFirstName: string;
  submitting: boolean;
  onClose: () => void;
  /** Focus returns to whatever had it, unless this handles it. */
  onCloseAutoFocus?: (event: Event) => void;
}

/** Asks the coach for a day and time. The caller sends it. */
export function RequestDialog(props: RequestDialogProps) {
  const { title, summary, aboveCalendar, swappedIn, coachFirstName, submitting, onClose, onCloseAutoFocus, ...input } = props;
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
                known={model.dayKnown}
                busy={model.dayBusy}
                availability={input.availability}
                coachFirstName={coachFirstName}
              />
            )}
          </div>
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <TimeField suggestions={model.suggestions} value={model.time} onChange={model.onTimeChange} />
              <p role="status" className="min-h-4 text-xs text-muted-foreground">
                {model.coachBusy && `${coachFirstName} is busy then.`}
              </p>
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
  known: boolean;
  busy: BusySession[];
  availability: Availability;
  coachFirstName: string;
}

function CoachDay({ day, known, busy, availability, coachFirstName }: CoachDayProps) {
  if (availability.kind === "loaded" && known && busy.length > 0) {
    return (
      <div className="text-xs">
        <BusyList heading={`${coachFirstName}'s busy times on ${formatWeekdayDate(day)}`} sessions={busy} />
      </div>
    );
  }
  return <p className="text-xs text-muted-foreground">{coachDayLine({ day, known, availability, coachFirstName })}</p>;
}

function coachDayLine({ day, known, availability, coachFirstName }: Omit<CoachDayProps, "busy">): string {
  switch (availability.kind) {
    case "loading":
      return `Checking ${coachFirstName}'s calendar…`;
    case "error":
      return `Couldn't check ${coachFirstName}'s calendar.`;
    case "loaded":
      // Never "free": only sessions booked in this app are known.
      return known
        ? `Nothing booked for ${coachFirstName} on ${formatWeekdayDate(day)}.`
        : `${coachFirstName}'s busy times aren't known this far ahead.`;
    default: {
      const _exhaustive: never = availability;
      throw new Error(`Unhandled availability: ${JSON.stringify(_exhaustive)}`);
    }
  }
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
