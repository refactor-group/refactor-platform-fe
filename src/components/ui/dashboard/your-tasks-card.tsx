"use client";

import { type FocusEvent, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/components/lib/utils";
import { Button } from "@/components/ui/button";
import { CardError } from "@/components/ui/errors/card-error";
import {
  BriefingCard,
  BriefingCardLabel,
  BriefingCardTone,
  FocusableBriefingCardLabel,
  PlaceholderBar,
} from "@/components/ui/dashboard/briefing-card";
import { YourTasksCardEmpty } from "@/components/ui/dashboard/your-tasks-card-empty";
import { YourTasksSessionRow } from "@/components/ui/dashboard/your-tasks-session-row";
import { type DisplayRow, RowPhase, useSettlingRows } from "@/components/ui/dashboard/use-settling-rows";
import { TaskWindow } from "@/lib/briefing-window";
import { type YourTasksState, YourTasksStateKind } from "@/lib/hooks/use-your-tasks";
import { sessionStartIn } from "@/lib/session-window";
import { type Task, type TaskInput, sessionRows, unreviewedTaskCount, windowSessions } from "@/lib/your-tasks";
import { cardLabel, headline, moreText, workThroughLabel } from "@/lib/your-tasks-copy";
import { type Option, None, Some } from "@/types/option";

const VISIBLE_ROWS = 3;

interface YourTasksCardProps {
  window: TaskWindow;
  state: YourTasksState;
  retry: () => void;
  /** Opens the work-through dialog at a task, or at the first unfinished one. */
  onOpen: (start: Option<string>) => void;
  /** While the dialog is open the card keeps its rows, so finished sessions settle after it closes. */
  held: boolean;
}

function testIdOf(window: TaskWindow): string {
  switch (window) {
    case TaskWindow.Today:
      return "your-tasks-today-card";
    case TaskWindow.ThisWeek:
      return "your-tasks-this-week-card";
    default: {
      const _exhaustive: never = window;
      throw new Error(`Unhandled task window: ${_exhaustive}`);
    }
  }
}

function RowPlaceholder() {
  return (
    <div data-testid="your-tasks-row-placeholder" className="flex items-center gap-2.5 rounded-xl border px-3 py-2.5">
      <PlaceholderBar className="h-7 w-7 shrink-0 rounded-full" />
      <span className="min-w-0 flex-1">
        <span className="flex h-[1.4em] items-center text-item">
          <PlaceholderBar className="h-2.5 w-3/5" />
        </span>
        <span className="flex h-4 items-center">
          <PlaceholderBar className="h-2 w-2/5" />
        </span>
      </span>
    </div>
  );
}

// Mirrors YourTasksBody's layout and line heights so the card keeps its height when data lands.
function YourTasksCardLoading({ window }: { window: TaskWindow }) {
  return (
    <BriefingCard tone={BriefingCardTone.Standard} testId={testIdOf(window)}>
      <div aria-busy="true" className="flex flex-1 flex-col">
        <span className="sr-only">Loading your tasks</span>
        <BriefingCardLabel text={cardLabel(window)} />
        <div className="mt-2.5 text-subhead leading-[1.12]">
          <PlaceholderBar className="h-[1.12em] w-4/5" />
          <PlaceholderBar className="h-[1.12em] w-3/5" />
        </div>
        <div className="mt-[18px] space-y-2">
          {[0, 1, 2].map((i) => (
            <RowPlaceholder key={i} />
          ))}
        </div>
        <PlaceholderBar className="mt-auto h-10 min-h-11 w-full rounded-full sm:min-h-10" />
      </div>
    </BriefingCard>
  );
}

function YourTasksCardError({ window, retry }: { window: TaskWindow; retry: () => void }) {
  return (
    <BriefingCard tone={BriefingCardTone.Plain} testId={testIdOf(window)}>
      <BriefingCardLabel text={cardLabel(window)} />
      <CardError title="Couldn't load your tasks" retry={Some(retry)} />
    </BriefingCard>
  );
}

interface RowListProps {
  rows: DisplayRow[];
  window: TaskWindow;
  input: TaskInput;
  onOpen: (start: Option<string>) => void;
}

function RowList({ rows, window, input, onOpen }: RowListProps) {
  return (
    <ul className="mt-[18px] space-y-2">
      {rows.map(({ row, phase }) => (
        <li
          key={row.session.id}
          className={cn(
            "grid grid-rows-[1fr] first:[--row-collapse-gap:-0.5rem]",
            phase === RowPhase.Collapsing && "animate-row-collapse motion-reduce:animate-none"
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <YourTasksSessionRow
              row={row}
              window={window}
              viewerId={input.viewerId}
              timezone={input.timezone}
              settled={phase !== RowPhase.Live}
              onOpen={(taskId) => onOpen(Some(taskId))}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function MoreSessions({ hidden, onOpen }: { hidden: DisplayRow[]; onOpen: (start: Option<string>) => void }) {
  const waiting = hidden.filter((display) => display.phase === RowPhase.Live);
  if (waiting.length === 0) return null;
  return (
    <button
      type="button"
      className="mt-2 inline-flex min-h-11 items-center self-start rounded-sm text-xs text-muted-foreground underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
      onClick={() => onOpen(Some(waiting[0].row.firstTaskId))}
    >
      {moreText(waiting.length)}
    </button>
  );
}

interface YourTasksBodyProps {
  window: TaskWindow;
  input: TaskInput;
  tasks: Task[];
  onOpen: (start: Option<string>) => void;
  held: boolean;
}

function useLastSome<T>(value: Option<T>): Option<T> {
  const [last, setLast] = useState(value);
  if (value.some && (last.none || last.val !== value.val)) setLast(value);
  return value.some ? value : last;
}

/** Moves focus to the card label when the focused control inside the card is removed. */
function useKeepFocusInCard() {
  const labelRef = useRef<HTMLParagraphElement>(null);
  const focused = useRef<Option<Element>>(None);
  useEffect(() => {
    const active = document.activeElement;
    const dropped = active === null || active === document.body;
    if (dropped && focused.current.some && !focused.current.val.isConnected) labelRef.current?.focus();
  });
  const onFocus = (event: FocusEvent) => {
    focused.current = Some(event.target);
  };
  // A removed control can still fire blur; only a move elsewhere clears the memory.
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const left = !event.currentTarget.contains(event.relatedTarget);
    if (left && event.target.isConnected) focused.current = None;
  };
  return { labelRef, onFocus, onBlur };
}

function YourTasksBody({ window, input, tasks, onOpen, held }: YourTasksBodyProps) {
  const sessions = useMemo(() => windowSessions(window, input), [window, input]);
  const windowSessionIds = useMemo(() => new Set(sessions.map((session) => session.id)), [sessions]);
  const rows = useMemo(() => sessionRows(tasks, input), [tasks, input]);
  const unreviewedCount = unreviewedTaskCount(tasks);
  const displayed = useSettlingRows(rows, windowSessionIds, held);
  const title = headline(
    window,
    unreviewedCount,
    sessions.map((session) => sessionStartIn(session.date, input.timezone))
  );
  // The last finished rows settle under the headline they had.
  const shownTitle = useLastSome(title);
  const settling = displayed.some((display) => display.phase !== RowPhase.Live);
  const { labelRef, onFocus, onBlur } = useKeepFocusInCard();
  const empty = shownTitle.none || (title.none && !settling);

  return (
    <div className="contents" onFocus={onFocus} onBlur={onBlur}>
      <FocusableBriefingCardLabel ref={labelRef} text={cardLabel(window)} />
      {empty ? (
        <YourTasksCardEmpty window={window} sessionCount={sessions.length} />
      ) : (
        <>
              <h3 className="mt-2.5 text-subhead leading-[1.12] break-words">{shownTitle.val}</h3>
          <RowList rows={displayed.slice(0, VISIBLE_ROWS)} window={window} input={input} onOpen={onOpen} />
          <MoreSessions hidden={displayed.slice(VISIBLE_ROWS)} onOpen={onOpen} />
          {unreviewedCount > 0 && (
            <Button variant="secondary" className="mt-auto w-full min-h-11 sm:min-h-10" onClick={() => onOpen(None)}>
              {workThroughLabel(unreviewedCount)}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

/** The viewer's tasks before the sessions in one window: today, or the rest of this week. */
export function YourTasksCard({ window, state, retry, onOpen, held }: YourTasksCardProps) {
  switch (state.kind) {
    case YourTasksStateKind.Loading:
      return <YourTasksCardLoading window={window} />;
    case YourTasksStateKind.Error:
      return <YourTasksCardError window={window} retry={retry} />;
    case YourTasksStateKind.Loaded:
      return (
        <BriefingCard tone={BriefingCardTone.Standard} testId={testIdOf(window)}>
          <YourTasksBody window={window} input={state.input} tasks={state.tasks[window]} onOpen={onOpen} held={held} />
        </BriefingCard>
      );
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled your tasks state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
