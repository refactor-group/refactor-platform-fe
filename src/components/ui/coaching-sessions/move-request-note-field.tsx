import { useId } from "react";
import { Textarea, type TextareaProps } from "@/components/ui/textarea";

interface MoveRequestNoteFieldProps extends Omit<TextareaProps, "onChange"> {
  label: string;
  onChange: (note: string) => void;
}

export function MoveRequestNoteField({ label, onChange, ...props }: MoveRequestNoteFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2.5">
      <label htmlFor={id} className="text-label font-medium text-muted-foreground [overflow-wrap:anywhere]">
        {label}
      </label>
      <Textarea
        id={id}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-input text-base md:text-sm"
        {...props}
      />
    </div>
  );
}
