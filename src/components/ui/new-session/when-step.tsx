"use client";

import { Globe } from "lucide-react";
import { BusyNote } from "@/components/ui/new-session/busy-note";
import { DurationField } from "@/components/ui/new-session/duration-field";
import { MonthGrid } from "@/components/ui/new-session/month-grid";
import { PersonCalendarLine } from "@/components/ui/new-session/person-calendar-line";
import { TimeField } from "@/components/ui/new-session/time-field";
import type { WhenModel } from "@/lib/new-session-dialog-model";
import { busyOn } from "@/lib/scheduling";
import { None } from "@/types/option";

export function WhenStep(props: WhenModel) {
  const { day, clash, onTimeChange } = props;
  return (
    <div className="grid grid-cols-1 gap-7 modal:grid-cols-[minmax(0,1fr)_220px]">
      <div className="flex flex-col gap-4">
        <MonthGrid
          month={props.month}
          today={props.today}
          selected={day}
          busyOn={(date) => busyOn(props.busy, date, None)}
          tooltips={props.tooltips}
          onSelect={props.onSelectDay}
          onMonthChange={props.onMonthChange}
        />
        {day.some && (
          <BusyNote
            day={day.val}
            sessions={props.dayBusy}
            clash={clash}
            onUseInstead={(start) => onTimeChange(start.toFormat("HH:mm"))}
          />
        )}
      </div>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <TimeField suggestions={props.suggestions} value={props.time} onChange={onTimeChange} />
          {props.theirTime.some && (
            <p className="flex items-start gap-1 text-xs tabular-nums text-muted-foreground">
              <Globe aria-hidden className="mt-0.5 h-3 w-3 shrink-0" />
              {props.theirTime.val}
            </p>
          )}
          <PersonCalendarLine line={props.personLine} />
        </div>
        <DurationField value={props.minutes} onChange={props.onMinutesChange} />
      </div>
    </div>
  );
}
