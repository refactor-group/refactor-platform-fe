// Plain copy for a failed recording's `error_message` code (rs#580). Codes
// not listed here, and free-text messages, get the generic line.

const UNAVAILABLE = "The recording is no longer available.";
const GENERIC = "The recording bot couldn't record this session.";

const FAILURE_COPY: Readonly<Record<string, string>> = {
  timeout_exceeded_waiting_room:
    "Nobody let the recording bot into the meeting. Next time, admit it from the waiting room.",
  bot_kicked_from_waiting_room:
    "Someone in the meeting turned away the recording bot.",
  timeout_exceeded_noone_joined:
    "Nobody joined the meeting, so there was nothing to record.",
  recording_permission_denied: "The meeting host didn't allow recording.",
  meeting_not_found:
    "The recording bot couldn't find the meeting. Check the meeting link.",
  recording_expired: UNAVAILABLE,
  bot_not_found: UNAVAILABLE,
};

export function describeRecordingFailure(code: string | undefined): string {
  return (code !== undefined && Object.hasOwn(FAILURE_COPY, code))
    ? FAILURE_COPY[code]
    : GENERIC;
}
