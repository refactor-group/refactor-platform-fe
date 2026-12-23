// Jumping from a suggestion's quote to its transcript segment.

import type { ReactNode } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { DateTime } from "ts-luxon";
import { toast } from "@/lib/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TranscriptPanel } from "@/components/ui/coaching-sessions/transcript-panel";
import { SuggestedActionCard } from "@/components/ui/coaching-sessions/suggested-action-card";
import { RelationshipRole } from "@/types/relationship-role";
import { DueSource, type ActionSuggestion } from "@/types/transcript-suggestion";
import { type TranscriptSegment } from "@/types/transcription";
import { Some, None } from "@/types/option";
import { createMockAction, COACH_VIEWER } from "../../../test-utils";
import { createMockActionSuggestion } from "../../../factories/action-suggestion.factory";

vi.mock("@/lib/toast", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

vi.mock("@/lib/api/meeting-recordings", () => ({
  useMeetingRecording: () => ({ recording: null, isLoading: false, isError: undefined }),
}));

const segment = (id: string, role: RelationshipRole, text: string, startMs: number): TranscriptSegment => ({
  id,
  transcription_id: "tx-1",
  speaker_label: role === RelationshipRole.Coach ? "Jim Hodapp" : "Caleb Bourg",
  speaker_user_id: Some(role === RelationshipRole.Coach ? "coach-1" : "coachee-1"),
  speaker_role: Some(role),
  text,
  start_ms: startMs,
  end_ms: startMs + 4000,
  created_at: "2026-10-11T15:00:00Z",
});

const SEGMENTS = [
  segment("seg-1", RelationshipRole.Coach, "How did the week go?", 1000),
  segment("seg-2", RelationshipRole.Coachee, "I should get time with Dana by end of next week.", 81000),
  segment("seg-3", RelationshipRole.Coach, "Sounds good.", 90000),
];

vi.mock("@/lib/api/transcriptions", () => ({
  useTranscription: () => ({
    transcription: {
      id: "tx-1",
      coaching_session_id: "s-1",
      meeting_recording_id: "rec-1",
      external_id: "ext",
      status: "completed",
      created_at: "2026-10-11T15:00:00Z",
      updated_at: "2026-10-11T15:00:00Z",
    },
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  }),
  useTranscriptionSegments: () => ({
    segments: SEGMENTS,
    isLoading: false,
    isError: undefined,
    refresh: vi.fn(),
  }),
  TranscriptionApi: { downloadText: vi.fn() },
}));

function Wrapper({ children }: { children: ReactNode }) {
  return <TooltipProvider>{children}</TooltipProvider>;
}

function renderPanel(jumpTo: Parameters<typeof TranscriptPanel>[0]["jumpTo"]) {
  return render(
    <Wrapper>
      <TranscriptPanel
        sessionId="s-1"
        meetingUrl={undefined}
        viewerRole={None}
        isMaximized={false}
        onToggleMaximize={vi.fn()}
        onClose={vi.fn()}
        jumpTo={jumpTo}
      />
    </Wrapper>
  );
}

describe("TranscriptPanel jump", () => {
  beforeEach(() => vi.clearAllMocks());

  it("tags every segment with its id", () => {
    renderPanel(None);
    for (const s of SEGMENTS) {
      expect(document.querySelector(`[data-segment-id="${s.id}"]`)).not.toBeNull();
    }
  });

  it("centers and marks the requested segment, scrolling only the transcript", async () => {
    // jsdom has no layout or scrollBy; make the transcript box scroll on its own.
    const scrollBy = vi.fn();
    Element.prototype.scrollBy = scrollBy;
    const tall = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(2000);
    const short = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
    const scrollSpy = vi.spyOn(Element.prototype, "scrollIntoView");
    renderPanel(Some({ segmentId: "seg-2", nonce: 1 }));

    const target = document.querySelector('[data-segment-id="seg-2"]') as HTMLElement;
    await waitFor(() => expect(within(target).getByTestId("transcript-jump-mark")).toBeInTheDocument());
    const mark = within(target).getByTestId("transcript-jump-mark");
    expect(mark.tagName).toBe("MARK");
    expect(mark).toHaveTextContent("I should get time with Dana by end of next week.");
    expect(mark.className).toContain("bg-amber-300");
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ behavior: "smooth" }));
    const scrolled = scrollBy.mock.contexts[0] as HTMLElement;
    expect(scrolled.contains(target)).toBe(true);
    expect(scrolled).not.toBe(document.documentElement);
    expect(scrollSpy).not.toHaveBeenCalled();
    tall.mockRestore();
    short.mockRestore();
    expect(document.querySelectorAll('[data-testid="transcript-jump-mark"]')).toHaveLength(1);
    scrollSpy.mockRestore();
  });

  it("reports a jump once and keeps its mark after the request is dropped", async () => {
    const onJumpHandled = vi.fn();
    const panel = (jumpTo: Parameters<typeof TranscriptPanel>[0]["jumpTo"]) => (
      <Wrapper>
        <TranscriptPanel
          sessionId="s-1"
          meetingUrl={undefined}
          viewerRole={None}
          isMaximized={false}
          onToggleMaximize={vi.fn()}
          onClose={vi.fn()}
          jumpTo={jumpTo}
          onJumpHandled={onJumpHandled}
        />
      </Wrapper>
    );
    const { rerender } = render(panel(Some({ segmentId: "seg-2", nonce: 7 })));
    await waitFor(() => expect(onJumpHandled).toHaveBeenCalledWith(7));

    rerender(panel(None));

    const target = document.querySelector('[data-segment-id="seg-2"]') as HTMLElement;
    expect(within(target).getByTestId("transcript-jump-mark")).toBeInTheDocument();
    expect(onJumpHandled).toHaveBeenCalledTimes(1);
  });

  it("reports a jump to a missing segment too, so it is not retried on reopen", async () => {
    const onJumpHandled = vi.fn();
    render(
      <Wrapper>
        <TranscriptPanel
          sessionId="s-1"
          meetingUrl={undefined}
          viewerRole={None}
          isMaximized={false}
          onToggleMaximize={vi.fn()}
          onClose={vi.fn()}
          jumpTo={Some({ segmentId: "seg-404", nonce: 3 })}
          onJumpHandled={onJumpHandled}
        />
      </Wrapper>
    );
    await waitFor(() => expect(onJumpHandled).toHaveBeenCalledWith(3));
  });

  it("says so when the segment is not in this transcript", async () => {
    renderPanel(Some({ segmentId: "seg-404", nonce: 1 }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("That part of the transcript isn't available")
    );
    expect(screen.queryByTestId("transcript-jump-mark")).not.toBeInTheDocument();
  });
});

describe("SuggestedActionCard quote link", () => {
  it("asks to show its segment in the transcript", async () => {
    const onShowInTranscript = vi.fn();
    const suggestion: ActionSuggestion = createMockActionSuggestion({
      coaching_session_id: "s-1",
      proposal: { ...createMockAction({ assignee_ids: ["coachee-1"] }), due_phrase: None },
      quote: "I should get time with Dana by end of next week.",
      segment: {
        id: "seg-2",
        start_ms: 81000,
        speaker_role: Some(RelationshipRole.Coachee),
        speaker_label: "Caleb Bourg",
      },
      default_due: { at: DateTime.now(), source: Some(DueSource.NextSession) },
      created_at: DateTime.now(),
    });
    render(
      <Wrapper>
        <SuggestedActionCard
          suggestion={suggestion}
          viewer={COACH_VIEWER}
          locale="en-US"
          coachId="coach-1"
          coachName="Jim Hodapp"
          coacheeId="coachee-1"
          coacheeName="Caleb Bourg"
          onShowInTranscript={onShowInTranscript}
        />
      </Wrapper>
    );
    await userEvent.click(screen.getByRole("button", { name: /Show in transcript/ }));
    expect(onShowInTranscript).toHaveBeenCalledWith("seg-2");
  });
});
