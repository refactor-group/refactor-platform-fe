import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { YourTasksActionStep } from "@/components/ui/dashboard/your-tasks-action-step";
import { OVERDUE_META_CLASS } from "@/components/ui/status/status-meta";
import type { Action } from "@/types/action";
import { None, Some } from "@/types/option";
import { CHICAGO, NOW, OTHER, VIEWER, dueAction, local } from "../../../lib/your-tasks-fixtures";
import { SESSION, clickLink } from "./your-tasks-dialog-fixtures";
import { createMockGoal } from "../../../test-utils";

const h = vi.hoisted(() => ({
  goal: { goal: {} as unknown, isLoading: false, isError: undefined as unknown },
  source: { coachingSession: {} as unknown, isLoading: false, isError: undefined as unknown },
  goalIds: [] as unknown[],
  sourceIds: [] as unknown[],
}));

vi.mock("@/lib/api/goals", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/goals")>()),
  useGoal: (id: unknown) => {
    h.goalIds.push(id);
    return h.goal;
  },
}));
vi.mock("@/lib/api/coaching-sessions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/coaching-sessions")>()),
  useCoachingSession: (id: unknown) => {
    h.sourceIds.push(id);
    return h.source;
  },
}));
vi.mock("@/lib/hooks/use-user-timezone", () => ({ useUserTimezone: () => CHICAGO }));

function renderStep(action: Action = dueAction(), done = false) {
  const onClose = vi.fn();
  const onAssigneesChange = vi.fn();
  const onDueDateChange = vi.fn();
  render(
    <YourTasksActionStep
      action={action}
      session={SESSION}
      done={done}
      now={NOW}
      onStatusChange={vi.fn()}
      onDueDateChange={onDueDateChange}
      onAssigneesChange={onAssigneesChange}
      viewerId={VIEWER}
      timezone={CHICAGO}
      locale="us"
      onClose={onClose}
    />
  );
  return { onClose, onAssigneesChange, onDueDateChange };
}

function fieldRow(label: string): HTMLElement {
  const row = screen.getByText(label).parentElement;
  if (!row) throw new Error(`No ${label} row`);
  return row;
}

const assignedToRow = () => fieldRow("Assigned to");

function expectDueNote(text: string) {
  const row = fieldRow("Due");
  expect(within(row).getByRole("button", { name: /Aug \d+, 2026/ })).toBeInTheDocument();
  const note = within(row).getByText(text);
  OVERDUE_META_CLASS.split(" ").forEach((cls) => expect(note).toHaveClass(cls));
}

describe("YourTasksActionStep", () => {
  beforeEach(() => {
    h.goal = { goal: createMockGoal({ id: "g1", title: "Hand off the ops review" }), isLoading: false, isError: undefined };
    h.source = {
      coachingSession: { id: "prev", date: "2026-08-11T19:30:00" },
      isLoading: false,
      isError: undefined,
    };
    h.goalIds = [];
    h.sourceIds = [];
  });

  it("shows the status control and when the status last changed", () => {
    renderStep();
    expect(screen.getByRole("button", { name: "Status: In Progress" })).toBeInTheDocument();
    expect(screen.getByText("for 6 days")).toBeInTheDocument();
  });

  it("shows the action card's date pill, then the days overdue in amber", () => {
    renderStep();
    expect(within(fieldRow("Due")).getByRole("button", { name: /Aug 14, 2026/ })).toBeInTheDocument();
    expectDueNote("4 days overdue");
  });

  it("says one day overdue in the singular", () => {
    renderStep(dueAction({ due_by: Some(local("2026-08-17T12:00:00")) }));
    expectDueNote("1 day overdue");
  });

  it("shows Today in amber when due today", () => {
    renderStep(dueAction({ due_by: Some(local("2026-08-18T17:00:00")) }));
    expectDueNote("Today");
  });

  it("shows only the date pill when the date is ahead or the step is done", () => {
    renderStep(dueAction({ due_by: Some(local("2026-08-21T12:00:00")) }));
    renderStep(dueAction(), true);
    screen.getAllByText("Due").forEach((label) => {
      const row = label.parentElement as HTMLElement;
      expect(within(row).getAllByRole("button")).toHaveLength(1);
      expect(row.textContent).toMatch(/^DueAug \d+, 2026$/);
    });
  });

  it("has no Change link and reports the picked day", () => {
    const { onDueDateChange } = renderStep();
    expect(screen.queryByRole("button", { name: "Change" })).not.toBeInTheDocument();
    fireEvent.click(within(fieldRow("Due")).getByRole("button", { name: /Aug 14, 2026/ }));
    fireEvent.click(screen.getByRole("gridcell", { name: "20" }));
    expect(onDueDateChange.mock.calls[0][0].toISODate()).toBe("2026-08-20");
  });

  it("labels the assignees row Assigned to, with the picker and the names, and has no With row", () => {
    renderStep(dueAction({ assignee_ids: [VIEWER, OTHER] }));
    const row = assignedToRow();
    expect(within(row).getByRole("button", { name: "Assignees" })).toBeInTheDocument();
    expect(within(row).getByText("You and Priya")).toBeInTheDocument();
    expect(screen.queryByText("With")).not.toBeInTheDocument();
  });

  it("names only the viewer when they alone are assigned", () => {
    renderStep();
    expect(within(assignedToRow()).getByText("You")).toBeInTheDocument();
  });

  it("shows no names when nobody is assigned; the picker says Unassigned", () => {
    renderStep(dueAction({ assignee_ids: [] }));
    const row = assignedToRow();
    expect(within(row).getByText("Unassigned")).toBeInTheDocument();
    expect(row).not.toHaveTextContent("You");
  });

  it("removes the viewer through the picker with the new assignee ids", () => {
    const { onAssigneesChange } = renderStep(dueAction({ assignee_ids: [VIEWER, OTHER] }));
    fireEvent.click(screen.getByRole("button", { name: "Assignees" }));
    fireEvent.click(screen.getByRole("option", { name: /Jim/ }));
    expect(onAssigneesChange).toHaveBeenCalledWith([OTHER]);
  });

  it("gives the picker rows a 44px phone tap height and keeps the desktop height", () => {
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "Assignees" }));
    screen.getAllByRole("option").forEach((option) => {
      expect(option).toHaveClass("min-h-11", "sm:min-h-9");
      expect(option).not.toHaveClass("min-h-9");
    });
  });

  it("links the goal to the session's Goals panel", () => {
    renderStep(dueAction({ goal_id: Some("g1") }));
    expect(h.goalIds.at(-1)).toBe("g1");
    const link = screen.getByRole("link", { name: "Hand off the ops review" });
    expect(link).toHaveAttribute("href", "/coaching-sessions/s1?panel=goals");
  });

  it("leaves the goal row out when the action has no goal", () => {
    renderStep(dueAction({ goal_id: None }));
    expect(screen.queryByText("Goal")).not.toBeInTheDocument();
    expect(h.goalIds).toHaveLength(0);
  });

  it("links to the session the action came from", () => {
    renderStep();
    expect(h.sourceIds.at(-1)).toBe("prev");
    const link = screen.getByRole("link", { name: "Session on Aug 11" });
    expect(link).toHaveAttribute("href", "/coaching-sessions/prev?panel=actions");
  });

  it("explains the From link in a tooltip on focus, and leaves the Goal link without one", async () => {
    renderStep(dueAction({ goal_id: Some("g1") }));
    act(() => screen.getByRole("link", { name: "Hand off the ops review" }).focus());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    act(() => screen.getByRole("link", { name: "Session on Aug 11" }).focus());
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Open the session this action came from");
  });

  it("closes the dialog when a link is followed", () => {
    const { onClose } = renderStep(dueAction({ goal_id: Some("g1") }));
    clickLink(screen.getByRole("link", { name: "Session on Aug 11" }));
    clickLink(screen.getByRole("link", { name: "Hand off the ops review" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
