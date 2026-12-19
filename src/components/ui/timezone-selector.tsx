"use client";

import { useMemo, useState, type Ref } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getTimezones } from "@/lib/timezone-utils";

interface TimezoneSelectorProps {
  id?: string;
  ref?: Ref<HTMLButtonElement>;
  value?: string;
  /** A zone to keep listed whatever the field starts on, such as the saved one. */
  keepListed?: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

export function TimezoneSelector({
  id,
  ref,
  value,
  keepListed,
  onValueChange,
  placeholder = "Select time zone",
  className,
}: TimezoneSelectorProps) {
  const [initialValue] = useState(value);
  const timezones = useMemo(
    () => getTimezones([keepListed, initialValue, value].filter((tz): tz is string => !!tz)),
    [keepListed, initialValue, value]
  );
  const isLoading = timezones.length === 0;

  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger id={id} ref={ref} className={className}>
        <SelectValue
          placeholder={isLoading ? "Loading timezones..." : placeholder}
        />
      </SelectTrigger>
      <SelectContent>
        {isLoading ? (
          <SelectItem value="" disabled>
            Loading timezones...
          </SelectItem>
        ) : (
          timezones.map((tz) => (
            <SelectItem key={tz.value} value={tz.value}>
              {tz.label}
            </SelectItem>
          ))
        )}
      </SelectContent>
    </Select>
  );
}
