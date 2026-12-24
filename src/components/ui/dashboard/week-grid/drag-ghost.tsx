import type { DateTime } from "ts-luxon";
import { timeOfDay } from "@/lib/session-window";
import type { CardView } from "@/lib/week-grid/card";
import type { Option } from "@/types/option";

export interface DragGhostProps {
  view: CardView;
  hovered: Option<DateTime>;
  /** What the hovered time means for the other person. */
  line: Option<string>;
}

export function DragGhost({ view, hovered, line }: DragGhostProps) {
  return (
    <div className="relative w-[120px]">
      <div className="flex -rotate-2 cursor-grabbing flex-col gap-1 rounded-xl bg-card px-3 py-2.5 shadow-[0_18px_40px_rgba(0,0,0,.22)]">
        <span className="text-xs tabular-nums text-muted-foreground">
          {timeOfDay(hovered.some ? hovered.val : view.start)}
        </span>
        <span className="truncate text-[13px] font-semibold text-foreground">{view.name}</span>
      </div>
      {line.some && (
        <p
          data-testid="drag-line"
          className="absolute left-0 top-full mt-2 w-max max-w-[200px] rounded-lg bg-inverse px-2.5 py-1.5 text-[11px] text-inverse-foreground"
        >
          {line.val}
        </p>
      )}
    </div>
  );
}
