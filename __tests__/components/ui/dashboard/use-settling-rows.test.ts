import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RowPhase, useSettlingRows } from "@/components/ui/dashboard/use-settling-rows";
import { type TaskSessionRow, TopicsSummaryKind } from "@/lib/your-tasks";
import type { Id } from "@/types/general";
import { createMockEnrichedSession } from "../../../test-utils";

const mockReducedMotion = vi.fn(() => false);
vi.mock("@/lib/utils/motion", () => ({ prefersReducedMotion: () => mockReducedMotion() }));

function row(id: string, actionCount = 0): TaskSessionRow {
  return {
    session: createMockEnrichedSession({ id }),
    firstTaskId: `prepare:${id}`,
    topics: { kind: TopicsSummaryKind.NoTopics },
    actions: { count: actionCount, urgent: false },
  };
}

interface Props {
  rows: TaskSessionRow[];
  windowIds: ReadonlySet<Id>;
  held: boolean;
}

const ALL = new Set(["a", "b", "c"]);

function setup(initial: Partial<Props> = {}) {
  const props: Props = { rows: [row("a"), row("b"), row("c")], windowIds: ALL, held: false, ...initial };
  return renderHook((p: Props) => useSettlingRows(p.rows, p.windowIds, p.held), { initialProps: props });
}

const shape = (rows: { row: TaskSessionRow; phase: RowPhase }[]) => rows.map((d) => [d.row.session.id, d.phase]);

describe("useSettlingRows", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockReducedMotion.mockReturnValue(false);
  });
  afterEach(() => vi.useRealTimers());

  it("settles a finished row in place, collapses it, then removes it", () => {
    const { result, rerender } = setup();
    rerender({ rows: [row("a"), row("c")], windowIds: ALL, held: false });
    expect(shape(result.current)).toEqual([
      ["a", RowPhase.Live],
      ["b", RowPhase.Settled],
      ["c", RowPhase.Live],
    ]);
    act(() => vi.advanceTimersByTime(1400));
    expect(shape(result.current)[1]).toEqual(["b", RowPhase.Collapsing]);
    act(() => vi.advanceTimersByTime(320));
    expect(shape(result.current)).toEqual([
      ["a", RowPhase.Live],
      ["c", RowPhase.Live],
    ]);
  });

  it("removes a row at once when its session left the window", () => {
    const { result, rerender } = setup();
    rerender({ rows: [row("b"), row("c")], windowIds: new Set(["b", "c"]), held: false });
    expect(shape(result.current)).toEqual([
      ["b", RowPhase.Live],
      ["c", RowPhase.Live],
    ]);
  });

  it("removes a finished row at once under reduced motion", () => {
    mockReducedMotion.mockReturnValue(true);
    const { result, rerender } = setup();
    rerender({ rows: [row("a"), row("c")], windowIds: ALL, held: false });
    expect(shape(result.current)).toEqual([
      ["a", RowPhase.Live],
      ["c", RowPhase.Live],
    ]);
  });

  it("keeps the rows while held and settles the finished one on release", () => {
    const { result, rerender } = setup();
    const before = result.current;
    rerender({ rows: [row("a"), row("c")], windowIds: ALL, held: true });
    expect(result.current).toBe(before);
    rerender({ rows: [row("a"), row("c")], windowIds: ALL, held: false });
    expect(shape(result.current)[1]).toEqual(["b", RowPhase.Settled]);
  });

  it("updates a row still present in place", () => {
    const { result, rerender } = setup();
    rerender({ rows: [row("a"), row("b", 2), row("c")], windowIds: ALL, held: false });
    expect(shape(result.current)[1]).toEqual(["b", RowPhase.Live]);
    expect(result.current[1].row.actions.count).toBe(2);
  });

  it("leaves no timers behind when unmounted mid-settle", () => {
    const { rerender, unmount } = setup();
    rerender({ rows: [row("a"), row("c")], windowIds: ALL, held: false });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
