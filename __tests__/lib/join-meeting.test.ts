import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import { type CountdownState, countdownStateAfterCall } from "@/lib/coaching-session-countdown";
import {
  type ExistingTranscript,
  JoinAvailability,
  JoinIntent,
  existingTranscript,
  isRecordingLive,
  isRejoin,
  joinAvailability,
  joinIntent,
  joinLabel,
  safeMeetingUrl,
  type TranscriptRead,
} from "@/lib/join-meeting";
import { MeetingRecordingStatus } from "@/types/meeting-recording";
import { None, Some } from "@/types/option";
import { Provider } from "@/types/provider";
import { type Transcription, TranscriptionStatus } from "@/types/transcription";

const at = (iso: string) => DateTime.fromISO(iso, { zone: "utc" });
// 19:30 to 20:15 UTC.
const SESSION = { date: "2026-08-18T19:30:00", duration_minutes: 45 };
const ENDED_AT = at("2026-08-18T20:08:00");

const IDLE: CountdownState = { kind: "idle" };
const HELD: CountdownState = { kind: "held", endedAt: ENDED_AT };
const STATES: [string, CountdownState][] = [
  ["upcoming", { kind: "upcoming", minutes: 12 }],
  ["running", { kind: "running", minutesLeft: 27, elapsed: 0.4, minutesIn: 18 }],
  ["over", { kind: "over", minutes: 6 }],
  ["endedEarly", { kind: "endedEarly", minutes: 7, elapsed: 0.8, endedAt: ENDED_AT }],
  ["endedOver", { kind: "endedOver", minutes: 4, endedAt: ENDED_AT }],
];

const EXISTS: ExistingTranscript = { kind: "exists" };
const NONE: ExistingTranscript = { kind: "none" };

describe("joinIntent", () => {
  const COACH = {
    controlsRecording: true,
    recordingStatus: None,
    existing: NONE,
    startInFlight: false,
  };

  it("only opens the meeting for someone who doesn't control recording", () => {
    expect(joinIntent({ ...COACH, controlsRecording: false, existing: EXISTS })).toBe(
      JoinIntent.OpenOnly
    );
  });

  it("only opens the meeting while a start is in flight", () => {
    expect(joinIntent({ ...COACH, startInFlight: true, existing: EXISTS })).toBe(JoinIntent.OpenOnly);
  });

  it.each([
    MeetingRecordingStatus.Pending,
    MeetingRecordingStatus.Joining,
    MeetingRecordingStatus.WaitingRoom,
    MeetingRecordingStatus.InMeeting,
    MeetingRecordingStatus.Recording,
    MeetingRecordingStatus.Processing,
  ])("only opens the meeting while a recording is %s", (status) => {
    expect(joinIntent({ ...COACH, recordingStatus: Some(status), existing: EXISTS })).toBe(
      JoinIntent.OpenOnly
    );
  });

  it.each([MeetingRecordingStatus.Completed, MeetingRecordingStatus.Failed, MeetingRecordingStatus.Cancelled])(
    "asks before replacing a transcript after a %s recording",
    (status) => {
      expect(joinIntent({ ...COACH, recordingStatus: Some(status), existing: EXISTS })).toBe(
        JoinIntent.ConfirmReplace
      );
    }
  );

  it.each([MeetingRecordingStatus.Completed, MeetingRecordingStatus.Failed])(
    "records again after a %s recording with no transcript",
    (status) => {
      expect(joinIntent({ ...COACH, recordingStatus: Some(status) })).toBe(JoinIntent.OpenAndRecord);
    }
  );

  it("asks before replacing an existing transcript", () => {
    expect(joinIntent({ ...COACH, existing: EXISTS })).toBe(JoinIntent.ConfirmReplace);
  });

  it.each<ExistingTranscript>([{ kind: "loading" }, { kind: "failed" }])(
    "asks before recording while the transcript read is %o",
    (existing) => {
      expect(joinIntent({ ...COACH, existing })).toBe(JoinIntent.ConfirmReplace);
    }
  );

  it("opens and records otherwise", () => {
    expect(joinIntent(COACH)).toBe(JoinIntent.OpenAndRecord);
  });
});

describe("isRecordingLive", () => {
  it.each([MeetingRecordingStatus.InMeeting, MeetingRecordingStatus.Recording])("is live while %s", (status) => {
    expect(isRecordingLive(Some(status))).toBe(true);
  });

  it.each(
    Object.values(MeetingRecordingStatus).filter(
      (s) => s !== MeetingRecordingStatus.InMeeting && s !== MeetingRecordingStatus.Recording
    )
  )("is not live while %s", (status) => {
    expect(isRecordingLive(Some(status))).toBe(false);
  });

  it("is not live without a recording", () => {
    expect(isRecordingLive(None)).toBe(false);
  });
});

describe("joinAvailability", () => {
  const BEFORE_END = at("2026-08-18T17:00:00");
  const AT_END = at("2026-08-18T20:15:00");
  const availability = (state: CountdownState, now = BEFORE_END, cancelled = false, recordingLive = false) =>
    joinAvailability({ session: SESSION, state, now, cancelled, recordingLive });

  it.each(STATES)("is active while %s", (_, state) => {
    expect(availability(state)).toBe(JoinAvailability.Active);
  });

  it("is active while idle before the end", () => {
    expect(availability(IDLE)).toBe(JoinAvailability.Active);
  });

  it("has ended while idle at or after the end", () => {
    expect(availability(IDLE, AT_END)).toBe(JoinAvailability.Ended);
  });

  it("has ended once held", () => {
    expect(availability(HELD, AT_END)).toBe(JoinAvailability.Ended);
  });

  it("is active after the end while a recording is live", () => {
    expect(availability(IDLE, AT_END, false, true)).toBe(JoinAvailability.Active);
    expect(availability(HELD, AT_END, false, true)).toBe(JoinAvailability.Active);
  });

  it("is hidden for a cancelled session, even with a live recording", () => {
    expect(availability(STATES[1][1], BEFORE_END, true, true)).toBe(JoinAvailability.Hidden);
  });
});

describe("isRejoin", () => {
  const rejoin = (joined: boolean, state: CountdownState, now: DateTime) =>
    isRejoin({ joined, state, session: SESSION, now });

  it.each(STATES.slice(1))("is a rejoin once joined while %s", (_, state) => {
    expect(rejoin(true, state, at("2026-08-18T19:48:00"))).toBe(true);
    expect(rejoin(false, state, at("2026-08-18T19:48:00"))).toBe(false);
  });

  it.each<[string, CountdownState]>([
    ["upcoming", STATES[0][1]],
    ["idle", IDLE],
    ["held after the end", HELD],
  ])("is not a rejoin while %s", (_, state) => {
    expect(rejoin(true, state, at("2026-08-18T20:15:00"))).toBe(false);
  });
});

describe("joinLabel", () => {
  it.each([
    [Some(Provider.Google), "Join on Google Meet"],
    [Some(Provider.Zoom), "Join on Zoom"],
    [None, "Join"],
  ])("labels %o", (provider, label) => {
    expect(joinLabel(provider)).toBe(label);
  });
});

describe("a call that ended early in a long session", () => {
  // 2:00 to 4:00 PM in Chicago; the call ended at 2:20.
  const LONG = { date: "2026-08-18T19:00:00", duration_minutes: 120 };
  const CALL_ENDED = at("2026-08-18T19:20:00");
  const stateAt = (iso: string) => countdownStateAfterCall(LONG, at("2026-08-18T18:55:00"), CALL_ENDED, at(iso));
  const availability = (iso: string) =>
    joinAvailability({ session: LONG, state: stateAt(iso), now: at(iso), cancelled: false, recordingLive: false });
  const rejoin = (joined: boolean, iso: string) => isRejoin({ joined, state: stateAt(iso), session: LONG, now: at(iso) });

  it("is held, yet keeps Join and a rejoin before the scheduled end", () => {
    expect(stateAt("2026-08-18T19:51:00")).toEqual({ kind: "held", endedAt: CALL_ENDED });
    expect(availability("2026-08-18T19:51:00")).toBe(JoinAvailability.Active);
    expect(rejoin(true, "2026-08-18T19:51:00")).toBe(true);
    expect(rejoin(false, "2026-08-18T19:51:00")).toBe(false);
  });

  it.each(["2026-08-18T21:00:00", "2026-08-18T21:30:00"])("disables Join and isn't a rejoin from the end (%s)", (iso) => {
    expect(stateAt(iso)).toEqual({ kind: "held", endedAt: CALL_ENDED });
    expect(availability(iso)).toBe(JoinAvailability.Ended);
    expect(rejoin(true, iso)).toBe(false);
  });
});

describe("safeMeetingUrl", () => {
  it("keeps an https link", () => {
    expect(safeMeetingUrl("https://meet.google.com/abc-defg-hij")).toEqual(Some("https://meet.google.com/abc-defg-hij"));
  });

  it.each(["javascript:alert(1)", "http://meet.google.com/abc-defg-hij", "data:text/html,<script>alert(1)</script>", "", "not a url"])(
    "drops %j",
    (raw) => {
      expect(safeMeetingUrl(raw)).toEqual(None);
    }
  );
});

describe("existingTranscript", () => {
  const read = (over: Partial<TranscriptRead>): TranscriptRead => ({
    transcription: null,
    isLoading: false,
    isError: undefined,
    ...over,
  });
  const transcript = (status: TranscriptionStatus) => ({ status }) as Transcription;

  it.each<[string, TranscriptRead, ExistingTranscript["kind"]]>([
    ["loading", read({ isLoading: true }), "loading"],
    ["failed", read({ isError: new Error("boom") }), "failed"],
    ["none", read({}), "none"],
    ["a failed transcription", read({ transcription: transcript(TranscriptionStatus.Failed) }), "none"],
    ["a completed transcription", read({ transcription: transcript(TranscriptionStatus.Completed) }), "exists"],
  ])("reads %s", (_, input, kind) => {
    expect(existingTranscript(input).kind).toBe(kind);
  });
});
