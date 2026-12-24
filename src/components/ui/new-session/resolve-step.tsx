"use client";

import { cn } from "@/components/lib/utils";
import { DayCircle } from "@/components/ui/day-circle";
import { PersonCalendarLine } from "@/components/ui/new-session/person-calendar-line";
import { TimeField } from "@/components/ui/new-session/time-field";
import type { ResolveModel } from "@/lib/new-session-dialog-model";
import { keptWord } from "@/lib/schedule-draft";
import { timeOfDay } from "@/lib/session-window";

function KeepBoth({ model }: { model: ResolveModel }) {
  const kept = model.resolution.kind === "keep";
  const label = `${model.movable ? "keep" : "Keep"} ${keptWord(model.several)} at ${timeOfDay(model.newStart)}`;
  return (
    <p className="text-[13px] text-muted-foreground">
      {model.movable && "Or "}
      <button
        type="button"
        aria-pressed={kept}
        onClick={model.onKeep}
        className={cn(
          "inline-flex h-11 items-center rounded-sm font-medium underline underline-offset-2 tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring modal:h-auto motion-reduce:transition-none",
          kept ? "text-brand" : "text-foreground hover:text-brand"
        )}
      >
        {label}
      </button>
    </p>
  );
}

export function ResolveStep(model: ResolveModel) {
  return (
    <div className="flex flex-col gap-5">
      {model.movable && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {model.days.map(({ day, past }) => (
              <DayCircle
                key={day.toMillis()}
                day={day}
                past={past}
                selected={day.hasSame(model.selectedDay, "day")}
                onSelect={model.onSelectDay}
              />
            ))}
          </div>
          <div className="flex flex-col gap-2">
            <TimeField suggestions={model.suggestions} value={model.time} onChange={model.onTimeChange} />
            <PersonCalendarLine line={model.line} />
          </div>
        </>
      )}
      <KeepBoth model={model} />
    </div>
  );
}
