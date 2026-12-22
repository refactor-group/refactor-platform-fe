import { describe, expect, it } from "vitest";
import { MeetingRecordingStatus, isRecordingStoppable } from "@/types/meeting-recording";

describe("isRecordingStoppable", () => {
  it.each([
    [MeetingRecordingStatus.Pending, true],
    [MeetingRecordingStatus.Joining, true],
    [MeetingRecordingStatus.WaitingRoom, true],
    [MeetingRecordingStatus.InMeeting, true],
    [MeetingRecordingStatus.Recording, true],
    [MeetingRecordingStatus.Processing, false],
    [MeetingRecordingStatus.Completed, false],
    [MeetingRecordingStatus.Failed, false],
    [MeetingRecordingStatus.Cancelled, false],
  ])("%s → %s", (status, stoppable) => {
    expect(isRecordingStoppable(status)).toBe(stoppable);
  });
});
