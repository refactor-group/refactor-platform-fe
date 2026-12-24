import type { Option } from "@/types/option";

/** Holds its height while empty, so the fields below stay put. */
export function PersonCalendarLine({ line }: { line: Option<string> }) {
  return (
    <p role="status" className="min-h-4 text-xs text-muted-foreground">
      {line.some && line.val}
    </p>
  );
}
