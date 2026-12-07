import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { useSearchParams } from "next/navigation";
import { DateTime } from "ts-luxon";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ActionSectionContent } from "@/components/ui/coaching-sessions/action-section-content";
import { RelationshipRole } from "@/types/relationship-role";
import { DueSource, type ActionSuggestion } from "@/types/transcript-suggestion";
import { None, Some } from "@/types/option";
import { createMockAction, COACH_VIEWER } from "../../../test-utils";
import { createMockActionSuggestion } from "../../../factories/action-suggestion.factory";

function Wrapper({ children }: { children: ReactNode }) {
  return <TooltipProvider>{children}</TooltipProvider>;
}

const suggestion: ActionSuggestion = createMockActionSuggestion({
  coaching_session_id: "s-1",
  proposal: { ...createMockAction({ assignee_ids: ["coachee-1"] }), due_phrase: None },
  quote: "I'll book a one on one with my manager.",
  segment: { id: "seg-1", start_ms: 58000, speaker_role: None, speaker_label: "Jim H" },
  default_due: { at: DateTime.now(), source: Some(DueSource.NextSession) },
});

interface Review {
  reviewSuggestions: boolean;
  suggestionsSettled: boolean;
}

const NO_REVIEW: Review = { reviewSuggestions: false, suggestionsSettled: true };
const REVIEW_SETTLED: Review = { reviewSuggestions: true, suggestionsSettled: true };

function renderSection(actionSuggestions: ActionSuggestion[], review: Review = NO_REVIEW) {
  render(
    <Wrapper>
      <ActionSectionContent
        reviewActions={[createMockAction({ id: "due-1" })]}
        sessionActions={[]}
        actionSuggestions={actionSuggestions}
        {...review}
        viewer={COACH_VIEWER}
        locale="en-US"
        coachId="coach-1"
        coachName="Jim Hodapp"
        coacheeId="coachee-1"
        coacheeName="Caleb Bourg"
        isAddingAction={false}
        onAddingActionChange={vi.fn()}
        onStatusChange={vi.fn()}
        onDueDateChange={vi.fn()}
        onAssigneesChange={vi.fn()}
        onBodyChange={vi.fn().mockResolvedValue(undefined)}
      />
    </Wrapper>
  );
}

describe("New tab empty state with suggestions", () => {
  it("hides No actions yet while suggestions are pending", () => {
    renderSection([suggestion]);
    expect(screen.queryByText("No actions yet")).not.toBeInTheDocument();
  });

  it("shows No actions yet when there are neither actions nor suggestions", () => {
    renderSection([]);
    expect(screen.getByText("No actions yet")).toBeInTheDocument();
  });
});

describe("review landing", () => {
  it("says nothing is left once the list loads empty", () => {
    renderSection([], REVIEW_SETTLED);
    expect(screen.getByText("No suggested actions left to review")).toBeInTheDocument();
  });

  it("stays quiet while the list loads", () => {
    renderSection([], { reviewSuggestions: true, suggestionsSettled: false });
    expect(screen.queryByTestId("no-suggestions-left")).not.toBeInTheDocument();
  });

  it("shows the suggestions when some are pending", () => {
    renderSection([suggestion], REVIEW_SETTLED);
    expect(screen.getByTestId("suggested-actions-group")).toBeInTheDocument();
    expect(screen.queryByTestId("no-suggestions-left")).not.toBeInTheDocument();
  });

  it("shows no note on an ordinary visit", () => {
    renderSection([]);
    expect(screen.queryByTestId("no-suggestions-left")).not.toBeInTheDocument();
  });

  it("opens on New even with ?actions=due", () => {
    vi.mocked(useSearchParams).mockReturnValueOnce(
      new URLSearchParams({ actions: "due" }) as never
    );
    renderSection([suggestion], REVIEW_SETTLED);
    expect(screen.getByTestId("action-tab-new")).toHaveAttribute("aria-selected", "true");
  });
});
