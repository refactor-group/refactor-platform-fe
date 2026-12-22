import { describe, expect, it } from "vitest";
import { serializeCoachingSession, transformCoachingSession } from "@/types/coaching-session";
import { EntityApiError } from "@/types/entity-api-error";
import { MoveRequestFailure, MoveRequestStatus, moveRequestFailureOf, parseMoveRequest } from "@/types/move-request";
import { None, Some } from "@/types/option";
import { createMockSession } from "../test-utils";

const RAW = {
  id: "mr-1",
  coaching_session_id: "s-1",
  requester_id: "user-2",
  requested_start: "2026-08-20T20:00:00",
  note: "Dentist at two",
  status: "pending",
  created_at: "2026-08-17T15:00:00Z",
};

describe("parseMoveRequest", () => {
  it("keeps the naive UTC start and wraps the note", () => {
    const parsed = parseMoveRequest(RAW);
    if (parsed.none) throw new Error("expected a request");
    expect(parsed.val).toMatchObject({
      id: "mr-1",
      requester_id: "user-2",
      requested_start: "2026-08-20T20:00:00",
      note: Some("Dentist at two"),
      status: MoveRequestStatus.Pending,
    });
    expect(parsed.val.created_at.toMillis()).toBe(Date.parse(RAW.created_at));
  });

  it("reads a null note as None", () => {
    const parsed = parseMoveRequest({ ...RAW, note: null });
    expect(parsed.some && parsed.val.note).toEqual(None);
  });

  it.each([
    ["null", null],
    ["missing", undefined],
    ["an unknown status", { ...RAW, status: "paused" }],
    ["no start", { ...RAW, requested_start: null }],
  ])("reads %s as None", (_, raw) => {
    expect(parseMoveRequest(raw)).toEqual(None);
  });
});

describe("a session's move request", () => {
  const { move_request: _parsed, ...wire } = createMockSession({ id: "s-1", date: "2026-08-20T19:00:00" });

  it("is parsed from the read", () => {
    const { move_request } = transformCoachingSession({ ...wire, move_request: RAW });
    expect(move_request.some && move_request.val.id).toBe("mr-1");
  });

  it.each([
    ["null", { ...wire, move_request: null }],
    ["missing", wire],
  ])("is None when %s", (_, raw) => {
    expect(transformCoachingSession(raw).move_request).toEqual(None);
  });

  it("is never sent back", () => {
    const session = createMockSession({ move_request: parseMoveRequest(RAW) });
    expect(session.move_request.some).toBe(true);
    expect(serializeCoachingSession(session)).not.toHaveProperty("move_request");
  });
});

describe("moveRequestFailureOf", () => {
  const refused = (status: number, data: unknown) =>
    new EntityApiError("POST", "/x", Object.assign(new Error("no"), { isAxiosError: true, response: { status, data } }));

  it.each([
    [409, MoveRequestFailure.InsideNoticePeriod],
    [409, MoveRequestFailure.NotPending],
    [409, MoveRequestFailure.SessionStarted],
    [409, MoveRequestFailure.ParticipantNotAMember],
    [422, MoveRequestFailure.RequestedStartInPast],
    [422, MoveRequestFailure.RequestedStartUnchanged],
  ])("reads a %i's details.reason %s", (status, reason) => {
    expect(moveRequestFailureOf(refused(status, { details: { reason } }))).toBe(reason);
  });

  it.each<[string, unknown]>([
    ["an unknown reason", refused(409, { details: { reason: "brand_new" } })],
    ["a known word only in the message", refused(409, { message: "session_started" })],
    ["no details", refused(500, undefined)],
    ["a plain error", new Error("session_started")],
  ])("reads %s as Other", (_, error) => {
    expect(moveRequestFailureOf(error)).toBe(MoveRequestFailure.Other);
  });
});
