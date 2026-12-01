import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GoalFlowPages } from "@/components/ui/coaching-sessions/coaching-session-panel";
import { GoalFlowStep } from "@/components/ui/coaching-sessions/goal-flow";

const creatingFlow = {
  flow: { step: GoalFlowStep.Creating },
  direction: "forward",
  handleFormSubmit: vi.fn(),
  handleBack: vi.fn(),
} as never;

describe("GoalFlowPages", () => {
  it("shows the goal list, not an open create form, once read-only", () => {
    render(
      <GoalFlowPages
        linkedGoals={[]}
        goalFlow={creatingFlow}
        readOnly
        onUnlink={vi.fn()}
        onUpdateGoal={vi.fn()}
      />
    );
    expect(screen.getByText("No goals added yet")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("keeps the create form while writable", () => {
    render(
      <GoalFlowPages
        linkedGoals={[]}
        goalFlow={creatingFlow}
        readOnly={false}
        onUnlink={vi.fn()}
        onUpdateGoal={vi.fn()}
      />
    );
    expect(screen.getAllByRole("textbox").length).toBeGreaterThan(0);
  });
});
