import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  ActivityCell,
  ActivityColumn,
  type ActivityCellState,
} from "@/components/ui/members/list/activity-cell";
import type { ActivitySummary } from "@/lib/member-activity-copy";
import { None, Some } from "@/types/option";

const loaded = (summary: ActivitySummary): ActivityCellState => ({ kind: "loaded", summary });

function renderCell(state: ActivityCellState, column: ActivityColumn): HTMLElement {
  const { container } = render(<ActivityCell state={state} column={column} />);
  return container.querySelector<HTMLElement>('[role="cell"]')!;
}

describe("ActivityCell", () => {
  it.each([ActivityColumn.LastActive, ActivityColumn.LastLogin])("shows a skeleton bar while loading (%s)", (column) => {
    const cell = renderCell({ kind: "loading" }, column);
    expect(cell.querySelector(".animate-pulse")).not.toBeNull();
    expect(cell).toHaveTextContent("");
  });

  it.each([ActivityColumn.LastActive, ActivityColumn.LastLogin])("shows a faint dash when failed (%s)", (column) => {
    renderCell({ kind: "failed" }, column);
    const dash = screen.getByLabelText("Not available");
    expect(dash).toHaveTextContent("–");
    expect(dash).toHaveClass("text-faint");
  });

  it("shows Active now in positive with a dot, and the login time beside it", () => {
    const state = loaded({ kind: "activeNow", lastLogin: Some("2 hours ago") });
    const active = renderCell(state, ActivityColumn.LastActive);
    expect(active).toHaveTextContent("Active now");
    expect(screen.getByText("Active now")).toHaveClass("text-positive", "font-medium");
    expect(active.querySelector(".bg-positive-solid")).not.toBeNull();
    expect(renderCell(state, ActivityColumn.LastLogin)).toHaveTextContent("2 hours ago");
  });

  it("shows a bare relative time when seen before", () => {
    const state = loaded({ kind: "lastActive", when: "3 hours ago", lastLogin: Some("1 day ago") });
    expect(renderCell(state, ActivityColumn.LastActive)).toHaveTextContent(/^3 hours ago$/);
    expect(renderCell(state, ActivityColumn.LastLogin)).toHaveTextContent(/^1 day ago$/);
  });

  it("reads No activity yet in muted when logged in with nothing since", () => {
    const state = loaded({ kind: "notSeen", lastLogin: Some("5 days ago") });
    renderCell(state, ActivityColumn.LastActive);
    expect(screen.getByText("No activity yet")).toHaveClass("text-muted-foreground");
    expect(renderCell(state, ActivityColumn.LastLogin)).toHaveTextContent("5 days ago");
  });

  it("reads Never logged in in muted, with an empty login cell", () => {
    const state = loaded({ kind: "neverLoggedIn" });
    renderCell(state, ActivityColumn.LastActive);
    expect(screen.getByText("Never logged in")).toHaveClass("text-muted-foreground");
    expect(renderCell(state, ActivityColumn.LastLogin)).toBeEmptyDOMElement();
  });

  it("leaves the login cell empty when no login was recorded", () => {
    expect(renderCell(loaded({ kind: "notSeen", lastLogin: None }), ActivityColumn.LastLogin)).toBeEmptyDOMElement();
  });

  it("drops Last login below lg", () => {
    expect(renderCell({ kind: "loading" }, ActivityColumn.LastLogin)).toHaveClass("hidden", "lg:flex");
  });
});

