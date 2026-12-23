import type { DateTime } from "ts-luxon";
import { type CountdownState, type SessionTiming, sessionHasEnded } from "@/lib/coaching-session-countdown";
import { providerName } from "@/lib/scheduling-copy";
import { MeetingRecordingStatus, isRecordingTerminal } from "@/types/meeting-recording";
import { type Transcription, TranscriptionStatus } from "@/types/transcription";
import { None, Some, type Option } from "@/types/option";
import type { Provider } from "@/types/provider";

/** The stored meeting link, only when it is an https URL; anything else is never opened. */
export function safeMeetingUrl(raw: string): Option<string> {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? Some(url.toString()) : None;
  } catch {
    return None;
  }
}

export enum JoinIntent {
  OpenOnly = "open-only",
  OpenAndRecord = "open-and-record",
  ConfirmReplace = "confirm-replace",
}

/** Whether a new recording would replace a transcript; unknown counts as yes. */
export type ExistingTranscript = { kind: "loading" } | { kind: "failed" } | { kind: "none" } | { kind: "exists" };

export interface TranscriptRead {
  transcription: Transcription | null;
  isLoading: boolean;
  isError: unknown;
}

export function existingTranscript({ transcription, isLoading, isError }: TranscriptRead): ExistingTranscript {
  if (isLoading) return { kind: "loading" };
  if (isError) return { kind: "failed" };
  // A failed transcription holds nothing to lose.
  return transcription && transcription.status !== TranscriptionStatus.Failed ? { kind: "exists" } : { kind: "none" };
}

function mayReplaceTranscript(existing: ExistingTranscript): boolean {
  switch (existing.kind) {
    case "loading":
    case "failed":
    case "exists":
      return true;
    case "none":
      return false;
    default: {
      const unhandled: never = existing;
      throw new Error(`Unhandled transcript state: ${JSON.stringify(unhandled)}`);
    }
  }
}

export interface JoinIntentInput {
  controlsRecording: boolean;
  recordingStatus: Option<MeetingRecordingStatus>;
  existing: ExistingTranscript;
  startInFlight: boolean;
}

/** What a Join click does; a rejoin decides the same way. */
export function joinIntent(input: JoinIntentInput): JoinIntent {
  const { controlsRecording, recordingStatus, existing, startInFlight } = input;
  if (!controlsRecording || startInFlight) return JoinIntent.OpenOnly;
  if (recordingStatus.some && !isRecordingTerminal(recordingStatus.val)) return JoinIntent.OpenOnly;
  return mayReplaceTranscript(existing) ? JoinIntent.ConfirmReplace : JoinIntent.OpenAndRecord;
}

export function isRecordingLive(status: Option<MeetingRecordingStatus>): boolean {
  return (
    status.some &&
    (status.val === MeetingRecordingStatus.InMeeting || status.val === MeetingRecordingStatus.Recording)
  );
}

/** Shown to a coachee, who can't add the link themselves. */
export const COACH_ADDS_MEETING_LINK = "Your coach hasn't added a meeting link yet";

export enum JoinAvailability {
  /** Cancelled: the banner covers it. */
  Hidden = "hidden",
  /** Shown disabled once the session has ended. */
  Ended = "ended",
  Active = "active",
}

export interface JoinAvailabilityInput {
  session: SessionTiming;
  state: CountdownState;
  now: DateTime;
  cancelled: boolean;
  recordingLive: boolean;
}

export function joinAvailability(input: JoinAvailabilityInput): JoinAvailability {
  const { session, state, now, cancelled, recordingLive } = input;
  if (cancelled) return JoinAvailability.Hidden;
  if (recordingLive) return JoinAvailability.Active;
  switch (state.kind) {
    case "held":
    case "idle":
      return sessionHasEnded(session, now) ? JoinAvailability.Ended : JoinAvailability.Active;
    case "upcoming":
    case "running":
    case "over":
    case "endedEarly":
    case "endedOver":
      return JoinAvailability.Active;
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled countdown state: ${JSON.stringify(unhandled)}`);
    }
  }
}

const REJOIN_STATES: ReadonlySet<CountdownState["kind"]> = new Set(["running", "over", "endedEarly", "endedOver"]);

export interface RejoinInput {
  joined: boolean;
  state: CountdownState;
  session: SessionTiming;
  now: DateTime;
}

export function isRejoin({ joined, state, session, now }: RejoinInput): boolean {
  if (!joined) return false;
  // Held comes 30 min after an early end, which can be before the scheduled end.
  if (state.kind === "held") return !sessionHasEnded(session, now);
  return REJOIN_STATES.has(state.kind);
}

export function joinLabel(provider: Option<Provider>): string {
  return provider.some ? `Join on ${providerName(provider.val)}` : "Join";
}
