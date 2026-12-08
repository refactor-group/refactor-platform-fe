import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Settings } from "ts-luxon";
import { YourTasksActionStep } from "@/components/ui/dashboard/your-tasks-action-step";
import { OVERDUE_META_CLASS } from "@/components/ui/status/status-meta";
import { DoneReason, StepStateKind } from "@/lib/your-tasks-dialog-state";
import type { Action } from "@/types/action";
import { None, Some } from "@/types/option";
import {
  CHICAGO,
  NOW,
  VIEWER,
  actionBody,
  actionView,
  clickLink,
  dueAction,
  local,
} from "./your-tasks-dialog-fixtures";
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

const originalNow = Settings.now;

function renderStep(action: Action = dueAction(), view = actionView(action)) {
  const onClose = vi.fn();
  const body = actionBody(view);
  render(<YourTasksActionStep body={body} viewerId={VIEWER} timezone={CHICAGO} locale="us" onClose={onClose} />);
  return { onClose, body };
}

describe("YourTasksActionStep", () => {
  beforeEach(() => {
    Settings.now = () => NOW.toMillis();
    h.goal = { goal: createMockGoal({ id: "g1", title: "Hand off the ops review" }), isLoading: false, isError: undefined };
    h.source = {
      coachingSession: { id: "prev", date: "2026-08-11T19:30:00" },
      isLoading: false,
      isError: undefined,
    };
    h.goalIds = [];
    h.sourceIds = [];
  });

  afterEach(() => {
    Settings.now = originalNow;
  });

  it("shows the status control and when the status last changed", () => {
    renderStep();
    expect(screen.getByRole("button", { name: "Status: In Progress" })).toBeInTheDocument();
    expect(screen.getByText("since Aug 12")).toBeInTheDocument();
  });

  it("shows an overdue date in amber with the days overdue", () => {
    renderStep();
    const due = screen.getByText("Fri, Aug 14 · 4 days overdue");
    OVERDUE_META_CLASS.split(" ").forEach((cls) => expect(due).toHaveClass(cls));
  });

  it("says one day overdue in the singular", () => {
    renderStep(dueAction({ due_by: Some(local("2026-08-17T12:00:00")) }));
    expect(screen.getByText("Mon, Aug 17 · 1 day overdue")).toBeInTheDocument();
  });

  it("shows Today in amber when due today", () => {
    renderStep(dueAction({ due_by: Some(local("2026-08-18T17:00:00")) }));
    const due = screen.getByText("Today");
    OVERDUE_META_CLASS.split(" ").forEach((cls) => expect(due).toHaveClass(cls));
  });

  it("mutes the date once the step is done", () => {
    const action = dueAction({ due_by: Some(local("2026-08-21T12:00:00")) });
    renderStep(action, actionView(action, { kind: StepStateKind.Done, reason: DoneReason.Completed }));
    expect(screen.getByText("Fri, Aug 21")).toHaveClass("text-muted-foreground");
  });

  it("opens the date picker from Change", () => {
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByRole("grid")).toBeInTheDocument();
  });

  it("shows the other person's avatar and full name", () => {
    renderStep();
    expect(screen.getByText("Priya Raman")).toBeInTheDocument();
    expect(screen.getByText("PR")).toBeInTheDocument();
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

  it("closes the dialog when a link is followed", () => {
    const { onClose } = renderStep(dueAction({ goal_id: Some("g1") }));
    clickLink(screen.getByRole("link", { name: "Session on Aug 11" }));
    clickLink(screen.getByRole("link", { name: "Hand off the ops review" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
