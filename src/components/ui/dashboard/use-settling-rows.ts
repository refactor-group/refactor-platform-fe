import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/lib/utils/motion";
import type { TaskSessionRow } from "@/lib/your-tasks";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

export enum RowPhase {
  Live = "live",
  Settled = "settled",
  Collapsing = "collapsing",
}

export interface DisplayRow {
  row: TaskSessionRow;
  phase: RowPhase;
}

const SETTLE_MS = 1400;
const COLLAPSE_MS = 320;

const idOf = (display: DisplayRow): Id => display.row.session.id;
const live = (row: TaskSessionRow): DisplayRow => ({ row, phase: RowPhase.Live });

function keepsSettling(display: DisplayRow, windowSessionIds: ReadonlySet<Id>, reducedMotion: boolean): boolean {
  if (display.phase !== RowPhase.Live) return true;
  return windowSessionIds.has(idOf(display)) && !reducedMotion;
}

/** The new rows, with each finished row kept where it was, after the row it followed. */
function mergeRows(
  previous: DisplayRow[],
  rows: TaskSessionRow[],
  windowSessionIds: ReadonlySet<Id>,
  reducedMotion: boolean
): DisplayRow[] {
  const currentIds = new Set(rows.map((row) => row.session.id));
  const leading: DisplayRow[] = [];
  const following = new Map<Id, DisplayRow[]>();
  let anchor: Option<Id> = None;
  for (const display of previous) {
    const id = idOf(display);
    if (currentIds.has(id)) {
      anchor = Some(id);
    } else if (keepsSettling(display, windowSessionIds, reducedMotion)) {
      const settling = { row: display.row, phase: display.phase === RowPhase.Live ? RowPhase.Settled : display.phase };
      if (anchor.none) leading.push(settling);
      else following.set(anchor.val, [...(following.get(anchor.val) ?? []), settling]);
    }
  }
  return [...leading, ...rows.flatMap((row) => [live(row), ...(following.get(row.session.id) ?? [])])];
}

function withPhase(displayed: DisplayRow[], id: Id, phase: RowPhase): DisplayRow[] {
  return displayed.map((display) => (idOf(display) === id ? { ...display, phase } : display));
}

function without(displayed: DisplayRow[], id: Id): DisplayRow[] {
  return displayed.filter((display) => idOf(display) !== id);
}

interface View {
  rows: TaskSessionRow[];
  displayed: DisplayRow[];
}

/**
 * The rows to show: a session whose tasks are all done settles, collapses, then leaves.
 * While `held`, the rows shown don't change.
 */
export function useSettlingRows(
  rows: TaskSessionRow[],
  windowSessionIds: ReadonlySet<Id>,
  held: boolean
): DisplayRow[] {
  const [view, setView] = useState<View>(() => ({ rows, displayed: rows.map(live) }));
  if (!held && view.rows !== rows) {
    setView({ rows, displayed: mergeRows(view.displayed, rows, windowSessionIds, prefersReducedMotion()) });
  }

  const timers = useRef(new Map<Id, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    const settlingIds = new Set(view.displayed.filter((d) => d.phase !== RowPhase.Live).map(idOf));
    pending.forEach((timer, id) => {
      if (settlingIds.has(id)) return;
      clearTimeout(timer);
      pending.delete(id);
    });
    const update = (change: (displayed: DisplayRow[]) => DisplayRow[]) =>
      setView((current) => ({ ...current, displayed: change(current.displayed) }));
    view.displayed
      .filter((d) => d.phase === RowPhase.Settled && !pending.has(idOf(d)))
      .forEach((d) => {
        const id = idOf(d);
        pending.set(
          id,
          setTimeout(() => {
            update((displayed) => withPhase(displayed, id, RowPhase.Collapsing));
            pending.set(
              id,
              setTimeout(() => {
                pending.delete(id);
                update((displayed) => without(displayed, id));
              }, COLLAPSE_MS)
            );
          }, SETTLE_MS)
        );
      });
  }, [view.displayed]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
    };
  }, []);

  return view.displayed;
}
