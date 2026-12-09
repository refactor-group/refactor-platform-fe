import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DateTime } from "ts-luxon";
import { YourTasksCards } from "@/components/ui/dashboard/your-tasks-cards";
import { TaskWindow } from "@/lib/briefing-window";
import { type YourTasksState, YourTasksStateKind } from "@/lib/hooks/use-your-tasks";

const STATE: YourTasksState = { kind: YourTasksStateKind.Loading };
const refresh = vi.fn();
const useYourTasks = vi.fn(() => ({ state: STATE, refresh, now: DateTime.fromISO("2026-11-19T20:20:00Z") }));
vi.mock("@/lib/hooks/use-your-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-your-tasks")>()),
  useYourTasks: () => useYourTasks(),
}));

const cardProps: { window: TaskWindow; state: YourTasksState; retry: () => void }[] = [];
vi.mock("@/components/ui/dashboard/your-tasks-card", () => ({
  YourTasksCard: (props: (typeof cardProps)[number]) => {
    cardProps.push(props);
    return <div data-testid={`card-${props.window}`} />;
  },
}));

describe("YourTasksCards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cardProps.length = 0;
  });

  it("calls useYourTasks once per render", () => {
    const { rerender } = render(<YourTasksCards onOpen={vi.fn()} />);
    rerender(<YourTasksCards onOpen={vi.fn()} />);
    expect(cardProps).toHaveLength(4);
    expect(useYourTasks).toHaveBeenCalledTimes(2);
  });

  it("renders Today then This week from the same state", () => {
    render(<YourTasksCards onOpen={vi.fn()} />);
    expect(cardProps.map((p) => p.window)).toEqual([TaskWindow.Today, TaskWindow.ThisWeek]);
    expect(cardProps.every((p) => p.state === STATE && p.retry === refresh)).toBe(true);
    const cards = screen.getAllByTestId(/^card-/);
    expect(cards.map((c) => c.parentElement)).toEqual([cards[0].parentElement, cards[0].parentElement]);
  });
});
