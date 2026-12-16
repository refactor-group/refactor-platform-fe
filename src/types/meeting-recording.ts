import { DateTime } from "ts-luxon";
import type { Id } from "@/types/general";
import { type Option, None, Some } from "@/types/option";

// Must always reflect the Rust entity on the backend.
// See refactor-platform-rs PR #254: entity/src/meeting_recording.rs.

/**
 * Lifecycle status for a Recall.ai recording bot.
 *
 * String values match the serialized SeaORM enum names exactly so the
 * values can be used interchangeably with raw API payloads.
 */
export enum MeetingRecordingStatus {
  Pending = "pending",
  Joining = "joining",
  WaitingRoom = "waiting_room",
  InMeeting = "in_meeting",
  Recording = "recording",
  Processing = "processing",
  Completed = "completed",
  Failed = "failed",
  /** User cancelled mid-recording; terminal, may have a partial transcript. */
  Cancelled = "cancelled",
}

export function isMeetingRecordingStatus(
  value: unknown
): value is MeetingRecordingStatus {
  return (
    value === MeetingRecordingStatus.Pending ||
    value === MeetingRecordingStatus.Joining ||
    value === MeetingRecordingStatus.WaitingRoom ||
    value === MeetingRecordingStatus.InMeeting ||
    value === MeetingRecordingStatus.Recording ||
    value === MeetingRecordingStatus.Processing ||
    value === MeetingRecordingStatus.Completed ||
    value === MeetingRecordingStatus.Failed ||
    value === MeetingRecordingStatus.Cancelled
  );
}

/** Why the recording bot left the call. Matches the backend's `end_reason`. */
export enum MeetingRecordingEndReason {
  /** Everyone else left and stayed gone past the bot's wait: the call is over. */
  EveryoneLeft = "everyone_left",
  HostEnded = "host_ended",
  RemovedByHost = "removed_by_host",
  NoOneJoined = "no_one_joined",
  Inactivity = "inactivity",
  TimeLimit = "time_limit",
  /** A participant stopped the recording; goes with `Cancelled`. */
  Stopped = "stopped",
  Other = "other",
}

export function isMeetingRecordingEndReason(value: unknown): value is MeetingRecordingEndReason {
  return Object.values(MeetingRecordingEndReason).includes(value as MeetingRecordingEndReason);
}

/**
 * An active or completed recording for a coaching session.
 *
 * `audio_url` is intentionally absent — the backend omits it from API
 * serialization. `video_url` may be absent while the recording is in
 * progress and is populated after the bot finishes processing.
 */
export interface MeetingRecording {
  id: Id;
  coaching_session_id: Id;
  /**
   * Recall.ai's bot id, for correlating webhook events. None between the backend claiming the
   * session's recording and dispatching its bot.
   */
  bot_id: Option<string>;
  status: MeetingRecordingStatus;
  video_url?: string;
  duration_seconds?: number;
  started_at?: string;
  ended_at?: string;
  /** None while the bot is in the call, and for recordings from before the backend kept it. */
  end_reason: Option<MeetingRecordingEndReason>;
  error_message?: string;
  created_at: string;
  updated_at: string;
}

/**
 * Validates and narrows an API payload to `MeetingRecording`. Throws on
 * shape drift (e.g. a new backend status enum the frontend doesn't
 * recognize yet) so SWR surfaces it as `error` rather than silently
 * narrowing to an invalid TS value.
 *
 * `null` is passed through unchanged: the GET endpoint returns null when
 * no recording exists for the session.
 */
export function parseMeetingRecording(value: unknown): MeetingRecording {
  if (typeof value !== "object" || value === null) {
    throw new Error("MeetingRecording payload is not an object");
  }
  const record = value as { status?: unknown; bot_id?: unknown; end_reason?: unknown };
  if (!isMeetingRecordingStatus(record.status)) {
    throw new Error(
      `Unknown meeting recording status: ${String(record.status)}`
    );
  }
  const botId = typeof record.bot_id === "string" ? Some(record.bot_id) : None;
  return {
    ...(value as Omit<MeetingRecording, "bot_id" | "end_reason">),
    bot_id: botId,
    end_reason: parseEndReason(record.end_reason),
  };
}

function parseEndReason(value: unknown): Option<MeetingRecordingEndReason> {
  if (value === null || value === undefined) return None;
  if (!isMeetingRecordingEndReason(value)) {
    throw new Error(`Unknown meeting recording end reason: ${String(value)}`);
  }
  return Some(value);
}

/**
 * Recording statuses that represent an active, in-progress lifecycle —
 * i.e., the UI should poll for updates and show live-state chrome.
 */
export function isRecordingInProgress(status: MeetingRecordingStatus): boolean {
  return (
    status === MeetingRecordingStatus.Pending ||
    status === MeetingRecordingStatus.Joining ||
    status === MeetingRecordingStatus.WaitingRoom ||
    status === MeetingRecordingStatus.InMeeting ||
    status === MeetingRecordingStatus.Recording ||
    status === MeetingRecordingStatus.Processing
  );
}

/** Terminal states: polling should stop. */
export function isRecordingTerminal(status: MeetingRecordingStatus): boolean {
  return (
    status === MeetingRecordingStatus.Completed ||
    status === MeetingRecordingStatus.Failed ||
    status === MeetingRecordingStatus.Cancelled
  );
}

const CALL_ENDED_REASONS: ReadonlySet<MeetingRecordingEndReason> = new Set([
  MeetingRecordingEndReason.EveryoneLeft,
  MeetingRecordingEndReason.HostEnded,
]);

/**
 * When the call itself ended. Any other reason the bot left (removed, a timeout, a stop)
 * says nothing about whether people are still talking.
 */
export function meetingEndedAt(recording: MeetingRecording | null): Option<DateTime> {
  const reason = recording?.end_reason;
  const ended = reason?.some && CALL_ENDED_REASONS.has(reason.val);
  if (!ended || !recording?.ended_at) return None;
  const endedAt = DateTime.fromISO(recording.ended_at);
  return endedAt.isValid ? Some(endedAt) : None;
}
