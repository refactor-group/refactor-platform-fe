import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DateTime } from "ts-luxon";
import { YourTasksCards } from "@/components/ui/dashboard/your-tasks-cards";
import { TaskWindow } from "@/lib/briefing-window";
import { type YourTasksState, YourTasksStateKind } from "@/lib/hooks/use-your-tasks";
import {
  YourTasksDialogStoreProvider,
  useYourTasksDialogStore,
} from "@/lib/providers/your-tasks-dialog-store-provider";
import type { YourTasksDialogStore } from "@/lib/stores/your-tasks-dialog-store";
import { type Option, None, Some } from "@/types/option";

const STATE: YourTasksState = { kind: YourTasksStateKind.Loading };
const refresh = vi.fn();
const useYourTasks = vi.fn(() => ({ state: STATE, refresh, now: DateTime.fromISO("2026-11-19T20:20:00Z") }));
vi.mock("@/lib/hooks/use-your-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-your-tasks")>()),
  useYourTasks: () => useYourTasks(),
}));

interface CardProps {
  window: TaskWindow;
  state: YourTasksState;
  retry: () => void;
  onOpen: (start: Option<string>) => void;
  held: boolean;
}
const cardProps: CardProps[] = [];
vi.mock("@/components/ui/dashboard/your-tasks-card", () => ({
  YourTasksCard: (props: CardProps) => {
    cardProps.push(props);
    return <div data-testid={`card-${props.window}`} />;
  },
}));

function setup() {
  const store = { current: undefined as unknown as YourTasksDialogStore };
  function Capture() {
    store.current = useYourTasksDialogStore((s) => s);
    return null;
  }
  const view = render(
    <YourTasksDialogStoreProvider>
      <Capture />
      <YourTasksCards />
    </YourTasksDialogStoreProvider>
  );
  return { store, view };
}

const latest = (window: TaskWindow) => cardProps.filter((p) => p.window === window).at(-1)!;

describe("YourTasksCards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cardProps.length = 0;
  });

  it("calls useYourTasks once per render", () => {
    const { view } = setup();
    view.rerender(
      <YourTasksDialogStoreProvider>
        <YourTasksCards />
      </YourTasksDialogStoreProvider>
    );
    expect(useYourTasks.mock.calls.length * 2).toBe(cardProps.length);
  });

  it("renders Today then This week from the same state", () => {
    setup();
    expect(cardProps.map((p) => p.window)).toEqual([TaskWindow.Today, TaskWindow.ThisWeek]);
    expect(cardProps.every((p) => p.state === STATE && p.retry === refresh)).toBe(true);
    const cards = screen.getAllByTestId(/^card-/);
    expect(cards.map((c) => c.parentElement)).toEqual([cards[0].parentElement, cards[0].parentElement]);
  });

  it("opens the dialog on each card's own window", () => {
    const { store } = setup();
    act(() => latest(TaskWindow.Today).onOpen(Some("prepare:s1")));
    expect(store.current.open.some && store.current.open.val.request).toEqual({
      kind: "window",
      window: TaskWindow.Today,
      start: Some("prepare:s1"),
    });
    act(() => latest(TaskWindow.ThisWeek).onOpen(None));
    expect(store.current.open.some && store.current.open.val.request).toEqual({
      kind: "window",
      window: TaskWindow.ThisWeek,
      start: None,
    });
  });

  it("holds only the card whose window the dialog is open on", () => {
    const { store } = setup();
    expect(latest(TaskWindow.Today).held).toBe(false);
    act(() => store.current.openWindow(TaskWindow.Today, None));
    expect(latest(TaskWindow.Today).held).toBe(true);
    expect(latest(TaskWindow.ThisWeek).held).toBe(false);
  });

  it("refreshes the tasks once when the dialog closes", () => {
    const { store } = setup();
    act(() => store.current.openWindow(TaskWindow.Today, None));
    expect(refresh).not.toHaveBeenCalled();
    const id = store.current.open.some ? store.current.open.val.id : -1;
    act(() => store.current.close(id));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
