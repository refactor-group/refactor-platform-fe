import type { DateTime } from "ts-luxon";
import { cn } from "@/components/lib/utils";
import { PersonAvatar } from "@/components/ui/avatar";
import { ROW_BASE, RowChevron } from "@/components/ui/open-session/session-row";
import { timeOfDay } from "@/lib/session-window";
import { TimelineStop, type TimelineRow, todayTimeline } from "@/lib/today-timeline";
import type { TodayEntry } from "@/lib/hooks/use-open-session-menu";
import type { Id } from "@/types/general";

interface TodayBlockProps {
  entries: TodayEntry[];
  now: DateTime;
  onSelect: (id: Id) => void;
}

const TIME_COLUMN = "w-[60px] shrink-0 text-right tabular-nums";
const DONE_FADE = "opacity-60";

/** Whether the rail runs up to the stop above and down to the one below. */
interface RailReach {
  up: boolean;
  down: boolean;
}

function nodeClasses(stop: TimelineStop): string {
  switch (stop) {
    case TimelineStop.Done:
      return "h-[9px] w-[9px] bg-brand-dot";
    case TimelineStop.Live:
      return "h-[11px] w-[11px] bg-brand shadow-[0_0_0_3px_hsl(var(--brand-tint-2))] animate-live-pulse";
    case TimelineStop.Upcoming:
      return "h-[9px] w-[9px] border-2 border-brand bg-card";
    default: {
      const _exhaustive: never = stop;
      throw new Error(`Unhandled timeline stop: ${_exhaustive}`);
    }
  }
}

function Rail({ reach, node }: { reach: RailReach; node: string }) {
  return (
    <span aria-hidden className="relative flex w-3 shrink-0 items-center justify-center self-stretch">
      {reach.up && <span className="absolute left-1/2 top-0 h-1/2 w-px -translate-x-1/2 bg-brand-border" />}
      {reach.down && <span className="absolute bottom-0 left-1/2 h-1/2 w-px -translate-x-1/2 bg-brand-border" />}
      <span data-slot="timeline-node" className={cn("relative rounded-full", node)} />
    </span>
  );
}

function StartTime({ start, faded }: { start: DateTime; faded: boolean }) {
  return (
    <span className={cn(TIME_COLUMN, faded && DONE_FADE)}>
      <span className="text-label font-medium text-foreground">{start.toFormat("h:mm")}</span>
      <span className="ml-0.5 text-tiny text-muted-foreground">{start.toFormat("a")}</span>
    </span>
  );
}

function Hint({ text, hot }: { text: string; hot: boolean }) {
  return (
    <span className={cn("shrink-0 text-xs tabular-nums", hot ? "font-medium text-brand" : "text-muted-foreground")}>
      {text}
    </span>
  );
}

interface StopRowProps {
  row: TimelineRow<TodayEntry>;
  reach: RailReach;
  onSelect: (id: Id) => void;
}

function StopRow({ row, reach, onSelect }: StopRowProps) {
  const { session, person } = row.entry;
  const done = row.stop === TimelineStop.Done;
  const live = row.stop === TimelineStop.Live;
  return (
    <button
      type="button"
      onClick={() => onSelect(session.id)}
      className={cn(ROW_BASE, "min-h-12 px-2.5", live ? "bg-card" : "hover:bg-card/90")}
    >
      <StartTime start={session.start} faded={done} />
      <Rail reach={reach} node={nodeClasses(row.stop)} />
      <span className={cn("flex min-w-0 flex-1 items-center gap-2.5 py-1.5", done && DONE_FADE)}>
        <PersonAvatar userId={person.userId} initials={person.initials} size={26} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-1.5">
            <span className="truncate text-item font-medium">{person.fullName}</span>
            {row.hint.some && <Hint text={row.hint.val} hot={live || session.liveness === "soon"} />}
          </span>
          <span className="block truncate text-label text-ink-2">{session.title}</span>
        </span>
      </span>
      <RowChevron />
    </button>
  );
}

function NowMarker({ now, reach }: { now: DateTime; reach: RailReach }) {
  const time = timeOfDay(now);
  return (
    <div role="separator" aria-label={`Now, ${time}`} className="flex h-4 items-center gap-2.5 px-2.5">
      <span className={cn(TIME_COLUMN, "text-[10.5px] font-medium leading-none text-brand")}>{time}</span>
      <Rail reach={reach} node="size-1.5 bg-brand" />
      <span className="h-px flex-1 bg-brand" />
    </div>
  );
}

type Stop = { kind: "row"; row: TimelineRow<TodayEntry> } | { kind: "now" };

function stopsOf(entries: TodayEntry[], now: DateTime): Stop[] {
  const { rows, nowAt } = todayTimeline(entries, now);
  const stops: Stop[] = rows.map((row) => ({ kind: "row", row }));
  if (nowAt.some) stops.splice(nowAt.val, 0, { kind: "now" });
  return stops;
}

export function TodayBlock({ entries, now, onSelect }: TodayBlockProps) {
  if (entries.length === 0) return null;
  const stops = stopsOf(entries, now);
  const reachOf = (i: number): RailReach => ({ up: i > 0, down: i < stops.length - 1 });
  return (
    <>
      <section className="mx-2.5 mb-1 mt-2 rounded-xl border border-brand-border bg-hero-wash p-1.5">
        <div className="px-2.5 pb-1.5 pt-1 text-xs font-medium text-brand">Today</div>
        {stops.map((stop, i) =>
          stop.kind === "now" ? (
            <NowMarker key="now" now={now} reach={reachOf(i)} />
          ) : (
            <StopRow key={stop.row.entry.session.id} row={stop.row} reach={reachOf(i)} onSelect={onSelect} />
          )
        )}
      </section>
      <div className="my-1 h-px bg-hairline" />
    </>
  );
}
