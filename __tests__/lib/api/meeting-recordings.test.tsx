import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { http, HttpResponse } from "msw";
import { server } from "@/test-utils/msw-server";
import { useMeetingRecording } from "@/lib/api/meeting-recordings";
import {
  MeetingRecordingEndReason,
  MeetingRecordingStatus,
  meetingEndedAt,
  parseMeetingRecording,
} from "@/types/meeting-recording";
import { None, Some } from "@/types/option";

// A concrete base URL so msw can match the hook's real requests.
vi.mock("@/site.config", () => ({
  siteConfig: { env: { backendServiceURL: "http://localhost:4000", backendApiVersion: "1.0.0-test" } },
}));

const RECORDING_URL = "http://localhost:4000/coaching_sessions/s-1/meeting_recording";

const recording = (overrides: Record<string, unknown> = {}) => ({
  id: "r-1",
  coaching_session_id: "s-1",
  bot_id: "bot-1",
  status: MeetingRecordingStatus.Pending,
  created_at: "2026-11-18T00:00:00Z",
  updated_at: "2026-11-18T00:00:00Z",
  ...overrides,
});

// A fresh cache per test, so one test's answer never stands in for the next one's request.
const fresh = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
);
const render = () => renderHook(() => useMeetingRecording("s-1"), { wrapper: fresh });

const ok = (data: unknown, status = 200) => HttpResponse.json({ status_code: status, data }, { status });

describe("parseMeetingRecording", () => {
  it("reads a bot id, or None for a claim whose bot isn't dispatched yet", () => {
    expect(parseMeetingRecording(recording()).bot_id).toEqual(Some("bot-1"));
    expect(parseMeetingRecording(recording({ bot_id: null })).bot_id).toEqual(None);
  });
});

describe("parseMeetingRecording: end_reason", () => {
  it("reads a known reason, and None for null or absent", () => {
    expect(parseMeetingRecording(recording({ end_reason: "everyone_left" })).end_reason).toEqual(
      Some(MeetingRecordingEndReason.EveryoneLeft)
    );
    expect(parseMeetingRecording(recording({ end_reason: null })).end_reason).toEqual(None);
    expect(parseMeetingRecording(recording()).end_reason).toEqual(None);
  });

  it("rejects a reason outside the contract", () => {
    expect(() => parseMeetingRecording(recording({ end_reason: "bot_kicked_from_call" }))).toThrow(
      /end reason/
    );
  });
});

describe("meetingEndedAt", () => {
  const ENDED_AT = "2026-11-18T16:12:00Z";
  const endedAt = (overrides: Record<string, unknown>) =>
    meetingEndedAt(
      parseMeetingRecording(
        recording({ status: MeetingRecordingStatus.Processing, ended_at: ENDED_AT, ...overrides })
      )
    );

  it.each([MeetingRecordingEndReason.EveryoneLeft, MeetingRecordingEndReason.HostEnded])(
    "is when the call ended once the bot left because %s",
    (end_reason) => {
      const ended = endedAt({ end_reason });
      expect(ended.some && ended.val.toMillis()).toBe(Date.parse(ENDED_AT));
    }
  );

  it.each([
    MeetingRecordingEndReason.RemovedByHost,
    MeetingRecordingEndReason.NoOneJoined,
    MeetingRecordingEndReason.Inactivity,
    MeetingRecordingEndReason.TimeLimit,
    MeetingRecordingEndReason.Stopped,
    MeetingRecordingEndReason.Other,
  ])("is None when the bot left because %s, since the call may go on", (end_reason) => {
    expect(endedAt({ end_reason })).toEqual(None);
  });

  it("is None while the reason is unknown, without a recording, or without an end time", () => {
    expect(endedAt({ end_reason: null })).toEqual(None);
    expect(meetingEndedAt(null)).toEqual(None);
    expect(endedAt({ end_reason: "everyone_left", ended_at: undefined })).toEqual(None);
  });
});

describe("useMeetingRecording: startRecording", () => {
  it("returns the recording it started, leaving the meeting link to the backend", async () => {
    const sent: unknown[] = [];
    server.use(
      http.get(RECORDING_URL, () => ok(null)),
      http.post(RECORDING_URL, async ({ request }) => {
        sent.push(await request.json());
        return ok(recording(), 201);
      })
    );
    const { result } = render();
    const started = await result.current.startRecording();
    expect(started.isOk() && started.value.kind).toBe("started");
    expect(sent).toEqual([{}]);
  });

  it("treats the other participant's running recording as success, and reads it", async () => {
    let reads = 0;
    server.use(
      http.get(RECORDING_URL, () => {
        reads += 1;
        return ok(reads === 1 ? null : recording({ bot_id: null }));
      }),
      http.post(RECORDING_URL, () =>
        HttpResponse.json(
          { status_code: 409, error: "conflict", details: { reason: "recording_already_active" } },
          { status: 409 }
        )
      )
    );
    const { result } = render();
    await waitFor(() => expect(reads).toBe(1));

    const started = await result.current.startRecording();
    expect(started.isOk() && started.value).toEqual({ kind: "already_active" });
    await waitFor(() => expect(result.current.recording?.status).toBe(MeetingRecordingStatus.Pending));
  });

  it("keeps any other refusal an error", async () => {
    server.use(
      http.get(RECORDING_URL, () => ok(null)),
      http.post(RECORDING_URL, () =>
        HttpResponse.json({ status_code: 409, error: "organization_archived" }, { status: 409 })
      )
    );
    const { result } = render();
    const started = await result.current.startRecording();
    expect(started.isErr() && started.error.status).toBe(409);
  });
});
