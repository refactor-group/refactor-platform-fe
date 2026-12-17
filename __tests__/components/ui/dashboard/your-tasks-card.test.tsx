import type { ReactElement } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateTime } from "ts-luxon";
import { YourTasksCard } from "@/components/ui/dashboard/your-tasks-card";
import { OVERDUE_META_CLASS } from "@/components/ui/status/status-meta";
import { TaskWindow } from "@/lib/briefing-window";
import { type YourTasksState, YourTasksStateKind } from "@/lib/hooks/use-your-tasks";
import { toSessionDate } from "@/lib/session-window";
import { type TaskInput, tasksByWindow } from "@/lib/your-tasks";
import type { Action } from "@/types/action";
import { RelationshipKind } from "@/types/coaching-relationship";
import type { EnrichedCoachingSession } from "@/types/coaching-session";
import { defaultCoachingSessionTopic } from "@/types/coaching-session-topic";
import { ItemStatus } from "@/types/general";
import { None, Some } from "@/types/option";

const mockReducedMotion = vi.fn(() => false);
vi.mock("@/lib/utils/motion", () => ({ prefersReducedMotion: () => mockReducedMotion() }));
import { createMockAction, createMockEnrichedSession, microsWireOf, mockParticipants } from "../../../test-utils";

const CHICAGO = "America/Chicago";
const VIEWER = "coach-1";
const NOW = DateTime.fromISO("2026-11-19T10:00:00", { zone: CHICAGO });
const local = (iso: string) => DateTime.fromISO(iso, { zone: CHICAGO });

const READY = Some([{ ...defaultCoachingSessionTopic(), user_id: VIEWER, created_at: local("2026-11-01T09:00:00") }]);

function session(
  id: string,
  start: string,
  first = "Alex",
  overrides: Partial<EnrichedCoachingSession> = {}
): EnrichedCoachingSession {
  return createMockEnrichedSession({
    id,
    date: toSessionDate(local(start)),
    topics: None,
    participants: Some(
      mockParticipants(VIEWER, "coachee-1", RelationshipKind.Coaching, {
        coachee: { first_name: first, last_name: "Chen", email: "c@example.com" },
      })
    ),
    ...overrides,
  });
}

function action(id: string, due: string, overrides: Partial<Action> = {}): Action {
  return createMockAction({
    id,
    coaching_session_id: "prev",
    due_by: Some(local(due)),
    created_at: local("2026-11-01T09:00:00"),
    assignee_ids: [VIEWER],
    status: ItemStatus.NotStarted,
    ...overrides,
  });
}

const PREV = session("prev", "2026-11-12T14:00:00");
const REVIEWED = { updated_at: local("2026-11-10T09:00:00"), viewer_last_reviewed_at: Some(microsWireOf(local("2026-11-18T09:00:00"))) };

function loaded(sessions: EnrichedCoachingSession[], actions: Action[] = []): YourTasksState {
  const input: TaskInput = {
    sessions,
    actionsByRelationship: new Map([["rel-1", actions]]),
    history: [PREV, ...sessions],
    viewerId: VIEWER,
    now: NOW,
    timezone: CHICAGO,
    dueZone: CHICAGO,
  };
  return { kind: YourTasksStateKind.Loaded, input, tasks: tasksByWindow(input) };
}

function renderCard(window: TaskWindow, state: YourTasksState) {
  const onOpen = vi.fn();
  const retry = vi.fn();
  render(<YourTasksCard window={window} state={state} retry={retry} onOpen={onOpen} held={false} />);
  return { onOpen, retry };
}

const rowButtons = () => screen.getAllByRole("button").filter((b) => b.className.includes("rounded-xl"));

describe("YourTasksCard", () => {
  it("lists today's sessions under a headline that counts their tasks", () => {
    renderCard(TaskWindow.Today, loaded([session("a", "2026-11-19T14:00:00"), session("b", "2026-11-19T16:30:00", "Priya")]));
    const card = screen.getByTestId("your-tasks-today-card");
    expect(within(card).getByText("Your tasks today")).toBeInTheDocument();
    expect(within(card).getByRole("heading")).toHaveTextContent("2 due before today's sessions");
    expect(screen.getByRole("button", { name: /Alex · 2:00 PM/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Priya · 4:30 PM/ })).toBeInTheDocument();
    expect(rowButtons()).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Work through them" })).toBeInTheDocument();
  });

  it("lets the name truncate before the session time", () => {
    renderCard(TaskWindow.Today, loaded([session("a", "2026-11-19T14:00:00")]));
    expect(screen.getByText("Alex")).toHaveClass("min-w-0", "truncate");
    expect(screen.getByText(/· 2:00 PM/)).toHaveClass("shrink-0", "sm:whitespace-nowrap");
  });

  it("wraps a long summary on desktop instead of truncating it", () => {
    const ready = session("a", "2026-11-19T14:00:00", "Alex", { topics: READY });
    const due = ["x", "y", "z"].map((id) => action(id, "2026-11-19T12:00:00"));
    renderCard(TaskWindow.Today, loaded([ready], due));
    const parts = ["Topics ready", "Review 3 actions due"].map((text) => screen.getByText(text));
    const summary = parts[0].parentElement!.parentElement!;
    expect(summary).toContainElement(parts[1]);
    expect(summary.className).not.toMatch(/truncate/);
  });

  describe("on phones", () => {
    const renderWeekRow = () =>
      renderCard(TaskWindow.ThisWeek, loaded([session("a", "2026-11-20T16:30:00")], [action("x", "2026-11-17T12:00:00")]));

    it("moves the time from line 1 to the head of line 2", () => {
      renderWeekRow();
      expect(screen.getByText(/· Fri 4:30 PM/)).toHaveClass("sr-only", "sm:not-sr-only");
      const phoneTime = screen.getByText("Fri 4:30 PM");
      expect(phoneTime.closest(".sm\\:hidden")).not.toBeNull();
    });

    it("wraps line 2 between whole parts and never truncates it", () => {
      renderWeekRow();
      const parts = ["Fri 4:30 PM", "No topics yet", "Review 1 action due"].map((text) => screen.getByText(text));
      parts.forEach((part) => expect(part).toHaveClass("whitespace-nowrap"));
      const line2 = parts[1].parentElement!.parentElement!;
      expect(line2).toContainElement(parts[0]);
      expect(line2).toContainElement(parts[2]);
      expect(line2).not.toHaveClass("truncate");
    });

    it("drops the chevron", () => {
      renderWeekRow();
      const chevron = rowButtons()[0].querySelector("[data-slot='row-chevron']")!;
      expect(chevron.parentElement).toHaveClass("hidden", "sm:inline-flex");
    });

    it("reads the name, the time once and the summary", () => {
      renderWeekRow();
      const row = screen.getByRole("button", { name: /Alex · Fri 4:30 PM No topics yet · Review 1 action due$/ });
      expect(row).toBe(rowButtons()[0]);
      expect(row.textContent!.match(/4:30 PM/g)).toHaveLength(2);
      expect(screen.queryByRole("button", { name: /4:30 PM.*4:30 PM/ })).not.toBeInTheDocument();
    });
  });

  it("says 'it' for a single task", () => {
    renderCard(TaskWindow.Today, loaded([session("a", "2026-11-19T14:00:00")]));
    expect(screen.getByRole("button", { name: "Work through it" })).toBeInTheDocument();
  });

  it("names the day when every week session falls on it", () => {
    renderCard(
      TaskWindow.ThisWeek,
      loaded([session("a", "2026-11-20T10:00:00"), session("b", "2026-11-20T15:00:00", "Priya")])
    );
    const card = screen.getByTestId("your-tasks-this-week-card");
    expect(within(card).getByRole("heading")).toHaveTextContent("2 due before Friday's sessions");
    expect(screen.getByRole("button", { name: /Alex · Fri 10:00 AM/ })).toBeInTheDocument();
  });

  it("shows three rows and opens the fourth session from the more line", () => {
    const { onOpen } = renderCard(
      TaskWindow.Today,
      loaded(["11", "12", "13", "14"].map((h, i) => session(`s${i + 1}`, `2026-11-19T${h}:00:00`)))
    );
    expect(rowButtons()).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "+1 more session" }));
    expect(onOpen).toHaveBeenCalledWith(Some("prepare:s4"));
  });

  it("gives the more line a phone tap target and the focus ring", () => {
    renderCard(
      TaskWindow.Today,
      loaded(["11", "12", "13", "14"].map((h, i) => session(`s${i + 1}`, `2026-11-19T${h}:00:00`)))
    );
    expect(screen.getByRole("button", { name: "+1 more session" })).toHaveClass(
      "min-h-11",
      "sm:min-h-0",
      "focus-visible:outline-none",
      "focus-visible:ring-2",
      "focus-visible:ring-ring"
    );
  });

  it("opens a row at its first task and the button at the first unfinished one", () => {
    const { onOpen } = renderCard(
      TaskWindow.Today,
      loaded([session("a", "2026-11-19T14:00:00"), session("b", "2026-11-19T16:30:00", "Priya")])
    );
    fireEvent.click(screen.getByRole("button", { name: /Priya/ }));
    expect(onOpen).toHaveBeenLastCalledWith(Some("prepare:b"));
    fireEvent.click(screen.getByRole("button", { name: "Work through them" }));
    expect(onOpen).toHaveBeenLastCalledWith(None);
  });

  it("marks the actions part when an action is overdue", () => {
    renderCard(TaskWindow.Today, loaded([session("a", "2026-11-19T14:00:00")], [action("x", "2026-11-17T12:00:00")]));
    expect(screen.getByText("Review 1 action due")).toHaveClass(...OVERDUE_META_CLASS.split(" "));
  });

  it("leaves the actions part muted when the action is due tomorrow", () => {
    renderCard(TaskWindow.ThisWeek, loaded([session("a", "2026-11-21T14:00:00")], [action("x", "2026-11-20T12:00:00")]));
    expect(screen.getByText("Review 1 action due")).not.toHaveClass("text-warning-text");
  });

  it("counts only unreviewed actions", () => {
    const reviewed = action("seen", "2026-11-17T12:00:00", REVIEWED);
    const completed = action("done", "2026-11-17T12:00:00", { status: ItemStatus.Completed });
    renderCard(TaskWindow.Today, loaded([session("a", "2026-11-19T14:00:00", "Alex", { topics: READY })], [reviewed, completed]));
    expect(screen.getByRole("heading")).toHaveTextContent("1 due before today's session");
    expect(screen.getByText("Review 1 action due")).not.toHaveClass("text-warning-text");
    expect(screen.getByRole("button", { name: "Work through it" })).toBeInTheDocument();
  });

  it("stays empty when the only action is reviewed", () => {
    const completed = action("done", "2026-11-17T12:00:00", { status: ItemStatus.Completed, ...REVIEWED });
    renderCard(TaskWindow.Today, loaded([session("a", "2026-11-19T14:00:00", "Alex", { topics: READY })], [completed]));
    expect(screen.getByText("Nothing due today")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows the empty state for today when every session is ready", () => {
    renderCard(TaskWindow.Today, loaded([session("a", "2026-11-19T14:00:00", "Alex", { topics: READY })]));
    expect(screen.getByText("Nothing due today")).toBeInTheDocument();
    expect(screen.getByText("You're ready for today's session.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows the week's empty state with no line", () => {
    renderCard(TaskWindow.ThisWeek, loaded([]));
    const card = screen.getByTestId("your-tasks-this-week-card");
    expect(within(card).getByText("Nothing else due this week")).toBeInTheDocument();
    expect(within(card).queryByText(/ready/)).not.toBeInTheDocument();
    expect(within(card).queryByRole("button")).not.toBeInTheDocument();
  });

  it("holds the loaded shape while loading, without motion", () => {
    renderCard(TaskWindow.Today, { kind: YourTasksStateKind.Loading });
    const card = screen.getByTestId("your-tasks-today-card");
    expect(card.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(within(card).getByText("Loading your tasks")).toHaveClass("sr-only");
    expect(within(card).getAllByTestId("your-tasks-row-placeholder")).toHaveLength(3);
    expect(card.querySelector(".animate-pulse")).toBeNull();
    expect(card).toHaveClass("min-h-[420px]");
  });

  it("uses the same shell height when loaded", () => {
    renderCard(TaskWindow.Today, loaded([session("a", "2026-11-19T14:00:00")]));
    expect(screen.getByTestId("your-tasks-today-card")).toHaveClass("min-h-[420px]");
  });

  it("shows a flat error card that retries", () => {
    const { retry } = renderCard(TaskWindow.Today, { kind: YourTasksStateKind.Error });
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load your tasks");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("your-tasks-today-card")).toHaveClass("shadow-none");
  });

  describe("when the window's last task is finished", () => {
    const pending = loaded([session("a", "2026-11-19T14:00:00")]);
    const finished = loaded([session("a", "2026-11-19T14:00:00", "Alex", { topics: READY })]);

    function finishLast() {
      const props = { window: TaskWindow.Today, retry: vi.fn(), onOpen: vi.fn(), held: false };
      const { rerender } = render(<YourTasksCard {...props} state={pending} />);
      rerender(<YourTasksCard {...props} state={finished} />);
    }

    afterEach(() => {
      vi.useRealTimers();
      mockReducedMotion.mockReturnValue(false);
    });

    it("settles the row under the last headline before the empty state", () => {
      vi.useFakeTimers();
      finishLast();
      expect(screen.getByRole("heading")).toHaveTextContent("1 due before today's session");
      expect(screen.getByText("Ready")).toBeInTheDocument();
      expect(screen.getByText("Done")).toBeInTheDocument();
      expect(screen.getByText("Done").className).not.toMatch(/(^|\s)(hidden|sm:\S+)/);
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      act(() => vi.advanceTimersByTime(1400));
      expect(screen.getByRole("listitem")).toHaveClass("animate-row-collapse");
      act(() => vi.advanceTimersByTime(320));
      expect(screen.getByText("Nothing due today")).toBeInTheDocument();
      expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
    });

    it("goes straight to the empty state under reduced motion", () => {
      mockReducedMotion.mockReturnValue(true);
      finishLast();
      expect(screen.getByText("Nothing due today")).toBeInTheDocument();
    });
  });

  describe("when a focused control inside the card goes away", () => {
    const pending = loaded([session("a", "2026-11-19T14:00:00")]);
    const finished = loaded([session("a", "2026-11-19T14:00:00", "Alex", { topics: READY })]);
    const props = { window: TaskWindow.Today, retry: vi.fn(), onOpen: vi.fn(), held: false };

    afterEach(() => mockReducedMotion.mockReturnValue(false));

    function renderWithOutside() {
      mockReducedMotion.mockReturnValue(true);
      return render(
        <>
          <button type="button">Outside</button>
          <YourTasksCard {...props} state={pending} />
        </>
      );
    }

    function rerenderWith(rerender: (ui: ReactElement) => void, state: YourTasksState) {
      rerender(
        <>
          <button type="button">Outside</button>
          <YourTasksCard {...props} state={state} />
        </>
      );
    }

    it("moves focus to the card label when the work-through button unmounts", () => {
      const { rerender } = renderWithOutside();
      act(() => screen.getByRole("button", { name: "Work through it" }).focus());
      rerenderWith(rerender, finished);
      expect(screen.getByText("Nothing due today")).toBeInTheDocument();
      expect(screen.getByText("Your tasks today")).toHaveFocus();
    });

    it("leaves focus outside the card alone", () => {
      const { rerender } = renderWithOutside();
      const outside = screen.getByRole("button", { name: "Outside" });
      act(() => outside.focus());
      rerenderWith(rerender, finished);
      expect(outside).toHaveFocus();
    });

    it("keeps focus on a button that stays mounted", () => {
      const { rerender } = renderWithOutside();
      const button = screen.getByRole("button", { name: "Work through it" });
      act(() => button.focus());
      rerenderWith(rerender, loaded([session("a", "2026-11-19T14:00:00"), session("b", "2026-11-19T16:30:00", "Priya")]));
      expect(screen.getByRole("button", { name: "Work through them" })).toBe(button);
      expect(button).toHaveFocus();
    });
  });
});
