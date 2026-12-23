import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { errAsync, okAsync, ResultAsync } from "neverthrow";
import { DateTime } from "ts-luxon";

import { RelationshipRole } from "@/types/relationship-role";
import { JoinMeetingButton } from "@/components/ui/coaching-sessions/join-meeting-button";
import { CoachingSessionCancelledContext } from "@/lib/contexts/coaching-session-cancelled-context";
import type { CountdownState } from "@/lib/coaching-session-countdown";
import { MeetingRecordingStatus } from "@/types/meeting-recording";
import { TranscriptionStatus } from "@/types/transcription";
import { Provider } from "@/types/provider";
import { None, Some, type Option } from "@/types/option";
import type { CoachingSession } from "@/types/coaching-session";
import { createMockSession } from "../../test-utils";

const recordingHookState: { recording: { status: MeetingRecordingStatus } | null } = { recording: null };
const transcriptionHookState: {
  transcription: { id: string; status: TranscriptionStatus } | null;
  isLoading: boolean;
  isError: unknown;
} = { transcription: null, isLoading: false, isError: undefined };

const startRecording = vi.fn((_meetingUrl: string): ResultAsync<unknown, unknown> =>
  okAsync({ kind: "started", recording: {} })
);

vi.mock("@/lib/api/meeting-recordings", () => ({
  useMeetingRecording: () => ({ recording: recordingHookState.recording, startRecording }),
}));
vi.mock("@/lib/api/transcriptions", () => ({
  useTranscription: () => ({ ...transcriptionHookState }),
}));

const START = DateTime.fromISO("2026-08-18T19:30:00Z");
const RUNNING: CountdownState = { kind: "running", minutesLeft: 27, elapsed: 0.4, minutesIn: 18 };
const RUNNING_NOW = START.plus({ minutes: 18 });
const AFTER_END = START.plus({ hours: 2 });

const countdown: { state: CountdownState; now: DateTime } = { state: RUNNING, now: RUNNING_NOW };
vi.mock("@/lib/contexts/coaching-session-countdown-context", () => ({
  useCoachingSessionCountdown: () => countdown,
}));

const toastError = vi.fn();
vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: (...args: unknown[]) => toastError(...args) },
}));

const MEETING_URL = "https://meet.google.com/abc-defg-hij";
const SESSION = createMockSession({
  date: "2026-08-18T19:30:00",
  duration_minutes: 45,
  meeting_url: MEETING_URL,
  provider: Provider.Google,
});

let openSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  recordingHookState.recording = null;
  transcriptionHookState.transcription = null;
  transcriptionHookState.isLoading = false;
  transcriptionHookState.isError = undefined;
  countdown.state = RUNNING;
  countdown.now = RUNNING_NOW;
  startRecording.mockClear();
  toastError.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  openSpy = vi.fn(() => null);
  Object.defineProperty(window, "open", { configurable: true, writable: true, value: openSpy });
});

interface RenderOptions {
  session?: Option<CoachingSession>;
  controlsRecording?: boolean;
  viewerRole?: Option<RelationshipRole>;
  cancelled?: boolean;
}

function renderJoin({ session = Some(SESSION), controlsRecording = true, viewerRole = Some(RelationshipRole.Coach), cancelled = false }: RenderOptions = {}) {
  return render(
    <CoachingSessionCancelledContext.Provider value={cancelled}>
      <JoinMeetingButton session={session} controlsRecording={controlsRecording} viewerRole={viewerRole} />
    </CoachingSessionCancelledContext.Provider>
  );
}

const joinButton = () => screen.getByRole("button", { name: /join|rejoin/i });

async function click(element: HTMLElement) {
  const user = userEvent.setup();
  await act(async () => {
    await user.click(element);
  });
}

describe("JoinMeetingButton labels", () => {
  it.each([
    [Provider.Google, "Join on Google Meet"],
    [Provider.Zoom, "Join on Zoom"],
    [undefined, "Join"],
  ])("reads by provider %s", (provider, label) => {
    renderJoin({ session: Some({ ...SESSION, provider }) });
    expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
  });

  it("is the primary pill, with no recording dot", () => {
    recordingHookState.recording = { status: MeetingRecordingStatus.Recording };
    renderJoin();
    expect(joinButton()).toHaveClass("bg-primary");
    expect(screen.queryByTestId("join-meeting-recording-dot")).not.toBeInTheDocument();
  });
});

describe("JoinMeetingButton visibility", () => {
  it("hides when cancelled", () => {
    renderJoin({ cancelled: true });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it.each<[string, CountdownState]>([
    ["held", { kind: "held", endedAt: AFTER_END }],
    ["idle", { kind: "idle" }],
  ])("is disabled with the ended tooltip once %s after the end", async (_, state) => {
    countdown.state = state;
    countdown.now = AFTER_END;
    renderJoin({ session: Some({ ...SESSION, provider: Provider.Zoom }) });
    const button = screen.getByRole("button", { name: "Join on Zoom" });
    expect(button).toBeDisabled();
    expect(button).toHaveClass("bg-primary");
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    await user.click(button);
    await user.hover(button.parentElement!);
    expect((await screen.findAllByText("This session has ended")).length).toBeGreaterThan(0);
    expect(openSpy).not.toHaveBeenCalled();
    expect(startRecording).not.toHaveBeenCalled();
  });

  it("stays hidden when cancelled after the end", () => {
    countdown.state = { kind: "held", endedAt: AFTER_END };
    countdown.now = AFTER_END;
    renderJoin({ cancelled: true });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows while a recording is live after the end", () => {
    countdown.state = { kind: "idle" };
    countdown.now = AFTER_END;
    recordingHookState.recording = { status: MeetingRecordingStatus.InMeeting };
    renderJoin();
    expect(joinButton()).toBeEnabled();
  });
});

describe("JoinMeetingButton clicks", () => {
  it("opens the meeting before starting one recording, for whoever controls recording", async () => {
    renderJoin();
    await click(joinButton());

    expect(openSpy).toHaveBeenCalledWith(MEETING_URL, "_blank", "noopener,noreferrer");
    expect(startRecording).toHaveBeenCalledTimes(1);
    expect(startRecording).toHaveBeenCalledWith(MEETING_URL);
    expect(openSpy.mock.invocationCallOrder[0]).toBeLessThan(startRecording.mock.invocationCallOrder[0]);
  });

  it("only opens the meeting for a coachee", async () => {
    renderJoin({ controlsRecording: false });
    await click(joinButton());
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(startRecording).not.toHaveBeenCalled();
  });

  it.each([MeetingRecordingStatus.InMeeting, MeetingRecordingStatus.Recording, MeetingRecordingStatus.Processing])(
    "only opens the meeting while a recording is %s",
    async (status) => {
      recordingHookState.recording = { status };
      renderJoin();
      await click(joinButton());
      expect(openSpy).toHaveBeenCalledTimes(1);
      expect(startRecording).not.toHaveBeenCalled();
    }
  );

  it("toasts when starting the transcription fails", async () => {
    startRecording.mockReturnValueOnce(errAsync(new Error("Recall.ai unavailable")));
    renderJoin();
    await click(joinButton());
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith("Couldn't start transcription");
  });
});

describe("JoinMeetingButton with an existing transcription", () => {
  beforeEach(() => {
    transcriptionHookState.transcription = { id: "t-1", status: TranscriptionStatus.Completed };
  });

  it("asks before replacing it, without opening the meeting yet", async () => {
    renderJoin();
    await click(joinButton());
    expect(screen.getByRole("alertdialog", { name: "Replace existing transcription?" })).toBeInTheDocument();
    expect(openSpy).not.toHaveBeenCalled();
  });

  it("joins without recording", async () => {
    renderJoin();
    await click(joinButton());
    await click(screen.getByRole("button", { name: "Join without recording" }));
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(startRecording).not.toHaveBeenCalled();
  });

  it("replaces: opens and starts a new recording", async () => {
    renderJoin();
    await click(joinButton());
    await click(screen.getByRole("button", { name: "Replace transcription" }));
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(startRecording).toHaveBeenCalledTimes(1);
    expect(openSpy.mock.invocationCallOrder[0]).toBeLessThan(startRecording.mock.invocationCallOrder[0]);
  });

  it("returns focus to Join when the dialog is kept", async () => {
    renderJoin();
    await click(joinButton());
    await click(screen.getByRole("button", { name: "Keep existing transcript" }));
    await waitFor(() => expect(document.activeElement).toBe(joinButton()));
  });

  it("returns focus to the pill after joining without recording", async () => {
    renderJoin();
    await click(joinButton());
    await click(screen.getByRole("button", { name: "Join without recording" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rejoin" })));
  });

  it.each([
    ["loads", { isLoading: true }],
    ["fails", { isError: new Error("boom") }],
  ])("asks before recording while the transcript read %s", async (_, read) => {
    transcriptionHookState.transcription = null;
    Object.assign(transcriptionHookState, read);
    renderJoin();
    await click(joinButton());
    expect(screen.getByRole("alertdialog", { name: "Replace existing transcription?" })).toBeInTheDocument();
    expect(startRecording).not.toHaveBeenCalled();
  });

  it("records straight away once the read finds no transcript", async () => {
    transcriptionHookState.transcription = null;
    renderJoin();
    await click(joinButton());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(startRecording).toHaveBeenCalledTimes(1);
  });

  it("starts straight away when the existing one failed", async () => {
    transcriptionHookState.transcription = { id: "t-1", status: TranscriptionStatus.Failed };
    renderJoin();
    await click(joinButton());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(startRecording).toHaveBeenCalledTimes(1);
  });
});

describe("JoinMeetingButton rejoin", () => {
  it("steps back to a secondary Rejoin after a click while running", async () => {
    renderJoin();
    await click(joinButton());
    const rejoin = screen.getByRole("button", { name: "Rejoin" });
    expect(rejoin).toHaveClass("bg-fill");
    expect(rejoin).not.toHaveClass("bg-primary");
  });

  it("records again for the coach when no recording is live", async () => {
    renderJoin();
    await click(joinButton());
    recordingHookState.recording = { status: MeetingRecordingStatus.Failed };
    await click(screen.getByRole("button", { name: "Rejoin" }));
    expect(openSpy).toHaveBeenCalledTimes(2);
    expect(startRecording).toHaveBeenCalledTimes(2);
  });

  it("only opens for the coachee", async () => {
    renderJoin({ controlsRecording: false });
    await click(joinButton());
    await click(screen.getByRole("button", { name: "Rejoin" }));
    expect(openSpy).toHaveBeenCalledTimes(2);
    expect(startRecording).not.toHaveBeenCalled();
  });

  it("opens again but starts no second recording while the first start is pending", async () => {
    startRecording.mockReturnValueOnce(ResultAsync.fromSafePromise(new Promise(() => {})));
    renderJoin();
    await click(joinButton());
    await click(screen.getByRole("button", { name: "Rejoin" }));
    expect(openSpy).toHaveBeenCalledTimes(2);
    expect(startRecording).toHaveBeenCalledTimes(1);
  });
});

describe("JoinMeetingButton disabled", () => {
  it("is disabled with the setup tooltip when there's no meeting link", async () => {
    renderJoin({ session: Some({ ...SESSION, meeting_url: undefined }) });
    expect(joinButton()).toBeDisabled();
    await userEvent.setup().hover(joinButton().parentElement!);
    expect((await screen.findAllByText("Set up a Google Meet link in Settings → Integrations")).length).toBeGreaterThan(0);
  });

  it("tells a coachee their coach adds the link", async () => {
    renderJoin({ session: Some({ ...SESSION, meeting_url: undefined }), controlsRecording: false, viewerRole: Some(RelationshipRole.Coachee) });
    await userEvent.setup().hover(joinButton().parentElement!);
    expect((await screen.findAllByText("Your coach hasn't added a meeting link yet")).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Settings → Integrations/)).not.toBeInTheDocument();
  });

  it("gives no advice until it knows who is looking", async () => {
    renderJoin({ session: Some({ ...SESSION, meeting_url: undefined }), viewerRole: None });
    expect(joinButton()).toBeDisabled();
    await userEvent.setup({ pointerEventsCheck: 0 }).hover(joinButton());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("treats a non-https link as no link and never opens it", async () => {
    renderJoin({ session: Some({ ...SESSION, meeting_url: "javascript:alert(1)" }) });
    expect(joinButton()).toBeDisabled();
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    await user.click(joinButton());
    await user.hover(joinButton().parentElement!);
    expect((await screen.findAllByText("Set up a Google Meet link in Settings → Integrations")).length).toBeGreaterThan(0);
    expect(openSpy).not.toHaveBeenCalled();
    expect(startRecording).not.toHaveBeenCalled();
  });

  it("is disabled with no tooltip while loading", async () => {
    renderJoin({ session: None });
    expect(joinButton()).toBeDisabled();
    await userEvent.setup().hover(joinButton());
    expect(screen.queryByText(/Settings → Integrations/)).not.toBeInTheDocument();
  });
});
