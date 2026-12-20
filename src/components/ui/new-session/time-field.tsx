"use client";

import type { DateTime } from "ts-luxon";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { JoinedTimezoneLabel } from "@/components/ui/timezone/timezone-label";
import { useTimezoneDisplay } from "@/lib/hooks/use-timezone-display";
import { timeOfDay } from "@/lib/session-window";
import { zoneLabel } from "@/lib/timezone-names";
import type { Option } from "@/types/option";

interface TimeFieldProps {
  suggestions: DateTime[];
  /** "HH:mm". */
  value: Option<string>;
  onChange: (time: string) => void;
}

const asValue = (time: DateTime): string => time.toFormat("HH:mm");

export function TimeField({ suggestions, value, onChange }: TimeFieldProps) {
  const { displayZone, profileZone, awayZone } = useTimezoneDisplay();
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-label font-medium text-muted-foreground">
        Time
        {awayZone.some && (
          <JoinedTimezoneLabel text={displayZone === profileZone ? "Your time zone" : zoneLabel(displayZone)} />
        )}
      </span>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-x-1.5 gap-y-2.5">
          {suggestions.map((time) => (
            <Chip
              key={time.toMillis()}
              size="md"
              selected={value.some && value.val === asValue(time)}
              onClick={() => onChange(asValue(time))}
              className="tabular-nums"
            >
              {timeOfDay(time)}
            </Chip>
          ))}
        </div>
      )}
      <Input
        type="time"
        aria-label="Start time"
        value={value.some ? value.val : ""}
        onChange={(event) => {
          if (event.target.value) onChange(event.target.value);
        }}
        className="h-11 tabular-nums modal:h-9"
      />
    </div>
  );
}
