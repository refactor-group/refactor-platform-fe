import type { ReactNode } from "react";
import type { DateTime } from "ts-luxon";
import { timeOfDay } from "@/lib/session-window";
import { nowLineIndex } from "@/lib/week-grid/week";
import { isSessionCard, type WeekItem } from "@/lib/week-grid/week-item";
import type { Option } from "@/types/option";

// Two pixels tall, so the time overhangs into the gaps instead of pushing cards down.
function NowLine({ now }: { now: DateTime }) {
  const time = timeOfDay(now);
  return (
    <div role="separator" aria-label={`Now, ${time}`} className="flex h-0.5 items-center gap-1">
      <span className="size-1.5 shrink-0 rounded-full bg-brand" />
      <span className="h-px flex-1 bg-brand" />
      <span className="shrink-0 text-[10.5px] font-medium leading-none tabular-nums text-brand">{time}</span>
    </div>
  );
}

/** Slots the now line among a day's rendered cards, or above its empty state. */
export function withNowLine(nodes: ReactNode[], items: WeekItem[], now: Option<DateTime>): ReactNode[] {
  if (now.none) return nodes;
  // A session under way marks now on its own card.
  if (items.some((item) => isSessionCard(item) && item.elapsed.some)) return nodes;
  const at = nowLineIndex(items, (item) => item.start, now.val);
  return [...nodes.slice(0, at), <NowLine key="now-line" now={now.val} />, ...nodes.slice(at)];
}

