import { describe, expect, it } from "vitest";
import { serializeCoachingSession, transformCoachingSession } from "@/types/coaching-session";
import { EntityApiError } from "@/types/entity-api-error";
import { MoveRequestFailure, MoveRequestStatus, moveRequestFailureOf, parseMoveRequest } from "@/types/move-request";
import { None, type Option, Some } from "@/types/option";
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

  it.each<[object, Option<string>]>([
    [{ answer_note: "In transit then" }, Some("In transit then")],
    [{ answer_note: null, note: null }, None],
    [{}, None],
  ])("reads the answer's note from %o", (wire, answer_note) => {
    expect(parseMoveRequest({ ...RAW, ...wire })).toMatchObject(Some({ answer_note }));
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

  it.each<[string, unknown]>([
    ["an unknown reason", refused(409, { details: { reason: "brand_new" } })],
    ["a known word only in the message", refused(409, { message: "session_started" })],
    ["no details", refused(500, undefined)],
    ["a plain error", new Error("session_started")],
  ])("reads %s as Other", (_, error) => {
    expect(moveRequestFailureOf(error)).toBe(MoveRequestFailure.Other);
  });
});
