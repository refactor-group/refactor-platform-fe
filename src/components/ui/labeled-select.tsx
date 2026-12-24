"use client";

import { useId } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Id } from "@/types/general";

interface LabeledSelectProps {
  label: string;
  options: { id: Id; name: string }[];
  selectedId: Id;
  disabled?: boolean;
  onChange: (id: Id) => void;
}

/** A dialog's select, with its label on the same line. */
export function LabeledSelect({ label, options, selectedId, disabled, onChange }: LabeledSelectProps) {
  const id = useId();
  return (
    <div className="flex max-w-[360px] items-center gap-3">
      <label htmlFor={id} className="shrink-0 text-sm text-muted-foreground">
        {label}
      </label>
      <Select value={selectedId} disabled={disabled} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-11 rounded-input bg-card text-item modal:h-10">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
