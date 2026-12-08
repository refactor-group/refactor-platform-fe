import { describe, expect, it } from "vitest";

import { describeRecordingFailure } from "@/lib/recording-failure-copy";

const GENERIC = "The recording bot couldn't record this session.";

describe("describeRecordingFailure", () => {
  it.each([
    ["timeout_exceeded_waiting_room", /nobody let the recording bot into the meeting/i],
    ["bot_kicked_from_waiting_room", /someone in the meeting turned away the recording bot/i],
    ["timeout_exceeded_noone_joined", /nobody joined the meeting/i],
    ["recording_permission_denied", /host didn't allow recording/i],
    ["meeting_not_found", /couldn't find the meeting/i],
    ["recording_expired", /no longer available/i],
    ["bot_not_found", /no longer available/i],
  ])("maps %s to plain copy", (code, copy) => {
    expect(describeRecordingFailure(code)).toMatch(copy);
  });

  it.each([
    ["nothing_recorded"],
    ["recording_failed"],
    ["some_new_recall_code"],
    ["The recording bot was never dispatched."],
    ["toString"],
    [undefined],
  ])("falls back to generic copy for %s", (code) => {
    expect(describeRecordingFailure(code)).toBe(GENERIC);
  });
});
