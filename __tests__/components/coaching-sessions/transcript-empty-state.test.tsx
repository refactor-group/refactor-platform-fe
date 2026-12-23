import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";

import { None, Some } from "@/types/option";
import { RelationshipRole } from "@/types/relationship-role";
import { TranscriptEmptyState } from "@/components/ui/coaching-sessions/transcript-empty-state";

describe("TranscriptEmptyState — no-meeting-url", () => {
  it("tells the user to set up a Google Meet link", () => {
    render(<TranscriptEmptyState variant={{ kind: "no-meeting-url", viewerRole: Some(RelationshipRole.Coach) }} />);
    expect(screen.getByText("No meeting link set")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /settings → integrations/i })
    ).toHaveAttribute("href", "/settings/integrations");
  });

  it("tells a coachee their coach adds the link, with nowhere to click", () => {
    render(<TranscriptEmptyState variant={{ kind: "no-meeting-url", viewerRole: Some(RelationshipRole.Coachee) }} />);
    expect(screen.getByText("Your coach hasn't added a meeting link yet.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("TranscriptEmptyState — no-recording", () => {
  it("gives no advice until it knows who is looking", () => {
    render(<TranscriptEmptyState variant={{ kind: "no-recording", viewerRole: None }} />);
    expect(screen.getByText("No transcript yet")).toBeInTheDocument();
    expect(screen.queryByText(/join meeting button|your coach/i)).not.toBeInTheDocument();
  });

  it("tells a coachee their coach records it", () => {
    render(<TranscriptEmptyState variant={{ kind: "no-recording", viewerRole: Some(RelationshipRole.Coachee) }} />);
    expect(screen.getByText("It will show here after your coach records the session.")).toBeInTheDocument();
    expect(screen.queryByText(/join meeting button/i)).not.toBeInTheDocument();
  });

  it("directs the user to the Join Meeting button (no in-panel action)", () => {
    render(<TranscriptEmptyState variant={{ kind: "no-recording", viewerRole: Some(RelationshipRole.Coach) }} />);
    expect(screen.getByText("No transcript yet")).toBeInTheDocument();
    expect(
      screen.getByText(/join meeting button/i)
    ).toBeInTheDocument();
    // Action moved to the header CTA — panel must not carry its own button.
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("TranscriptEmptyState — recording-live", () => {
  it("shows the formatted live duration with no in-panel Stop button", () => {
    render(
      <TranscriptEmptyState
        variant={{ kind: "recording-live", durationMs: 125_000 }}
      />
    );
    expect(screen.getByText(/transcription in progress/i)).toBeInTheDocument();
    expect(screen.getByText("2:05")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("TranscriptEmptyState — processing", () => {
  it("shows the generating-transcript loading message", () => {
    render(<TranscriptEmptyState variant={{ kind: "processing" }} />);
    expect(screen.getByText(/generating transcript/i)).toBeInTheDocument();
  });
});

describe("TranscriptEmptyState — recording-failed", () => {
  it("shows plain copy for the code, never the raw code or a retry hint", () => {
    render(
      <TranscriptEmptyState
        variant={{
          kind: "recording-failed",
          errorMessage: "timeout_exceeded_waiting_room",
        }}
      />
    );
    expect(screen.getByText("Recording failed")).toBeInTheDocument();
    expect(
      screen.getByText(/nobody let the recording bot into the meeting/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/timeout_exceeded/)).not.toBeInTheDocument();
    expect(screen.queryByText(/retry/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows the generic copy when no code is provided", () => {
    render(
      <TranscriptEmptyState variant={{ kind: "recording-failed" }} />
    );
    expect(screen.getByText("Recording failed")).toBeInTheDocument();
    expect(
      screen.getByText("The recording bot couldn't record this session.")
    ).toBeInTheDocument();
  });
});

describe("TranscriptEmptyState — transcription-failed", () => {
  it("shows a distinct title from recording-failed, with plain copy", () => {
    render(
      <TranscriptEmptyState variant={{ kind: "transcription-failed" }} />
    );
    expect(
      screen.getByText("Transcript generation failed")
    ).toBeInTheDocument();
    expect(
      screen.getByText("The transcript couldn't be created from the recording.")
    ).toBeInTheDocument();
  });
});

describe("TranscriptEmptyState — no-speech", () => {
  it("explains that no audio was captured", () => {
    render(<TranscriptEmptyState variant={{ kind: "no-speech" }} />);
    expect(screen.getByText("No speech detected")).toBeInTheDocument();
  });
});

describe("TranscriptEmptyState — recording-stopped", () => {
  it("says no transcript was made, without a spinner", () => {
    render(<TranscriptEmptyState variant={{ kind: "recording-stopped" }} />);
    expect(screen.getByText("Transcription stopped")).toBeInTheDocument();
    expect(screen.queryByText(/Generating transcript/)).not.toBeInTheDocument();
  });
});
