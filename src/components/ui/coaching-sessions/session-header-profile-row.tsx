import type { Option } from "@/types/option";

interface SessionHeaderProfileRowProps {
  label: string;
  /** None keeps the row's height with no value, while it loads. */
  value: Option<string>;
}

export function SessionHeaderProfileRow({ label, value }: SessionHeaderProfileRowProps) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-4">
      <span className="text-label text-muted-foreground">{label}</span>
      {value.some && <span className="text-right text-item text-ink-2 tabular-nums">{value.val}</span>}
    </div>
  );
}
