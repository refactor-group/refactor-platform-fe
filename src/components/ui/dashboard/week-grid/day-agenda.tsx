import { useId } from "react";
import type { DateTime } from "ts-luxon";
import type { DayGroup } from "@/lib/week-grid/week";
import { isSessionCard, type WeekItem, weekItemId } from "@/lib/week-grid/week-item";
import type { Option } from "@/types/option";
import { withNowLine } from "./now-line";
import { SessionCardHint, SessionCardLayout } from "./session-card";
import { WeekItemCard, type WeekItemHandlers } from "./week-item-card";

export interface DayAgendaProps {
  group: DayGroup<WeekItem>;
  handlers: WeekItemHandlers;
  now: Option<DateTime>;
  isUnloaded: boolean;
  isLoading: boolean;
}

export function DayAgenda({ group, handlers, now, isUnloaded, isLoading }: DayAgendaProps) {
  const headingId = useId();
  const nodes = isLoading
    ? [<div key="loading" role="status" aria-label="Loading sessions" className="min-h-14 rounded-xl border border-dashed border-border" />]
    : withNowLine(agendaNodes(group, handlers, isUnloaded), group.items, now);
  return (
    <section aria-labelledby={headingId} className="mt-6 flex flex-col gap-2.5">
      <h3 id={headingId} className="text-sm font-semibold text-foreground">
        {group.day.toFormat("cccc, LLLL d")}
      </h3>
      <SessionCardHint active={group.items.some(isSessionCard)}>{nodes}</SessionCardHint>
    </section>
  );
}

function agendaNodes(
  group: DayGroup<WeekItem>,
  handlers: WeekItemHandlers,
  isUnloaded: boolean
) {
  if (group.items.length === 0) {
    if (isUnloaded) return [];
    return [<NoSessions key="none" />];
  }
  return group.items.map((item) => (
    <WeekItemCard key={weekItemId(item)} item={item} layout={SessionCardLayout.Agenda} handlers={handlers} />
  ));
}

// Scheduling on a phone goes through Schedule session in the header.
function NoSessions() {
  return (
    <div className="flex min-h-14 items-center rounded-xl border border-dashed border-border px-4 py-2">
      <p className="text-sm text-muted-foreground">No sessions</p>
    </div>
  );
}
