import { describe, expect, it } from "vitest";
import {
  CoachingSessionRequestFailure,
  coachingSessionRequestFailureOf,
  CoachingSessionRequestStatus,
  parseCoachingSessionRequest,
  parseCoachingSessionRequests,
} from "@/types/coaching-session-request";
import { EntityApiError } from "@/types/entity-api-error";
import { None, Some } from "@/types/option";

const RAW = {
  id: "sr-1",
  coaching_relationship_id: "rel-1",
  organization_id: "org-1",
  requester_id: "user-2",
  requested_start: "2026-01-08T21:00:00",
  duration_minutes: 45,
  note: "Before the review",
  answer_note: "See you then",
  status: "accepted",
  coaching_session_id: "s-1",
  created_at: "2026-01-05T15:00:00Z",
};

describe("parseCoachingSessionRequest", () => {
  it("reads every field, keeping the naive UTC start", () => {
    const parsed = parseCoachingSessionRequest(RAW);
    if (parsed.none) throw new Error("expected a request");
    const { created_at, ...rest } = parsed.val;
    expect(rest).toEqual({
      id: "sr-1",
      coaching_relationship_id: "rel-1",
      organization_id: "org-1",
      requester_id: "user-2",
      requested_start: "2026-01-08T21:00:00",
      duration_minutes: 45,
      note: Some("Before the review"),
      answer_note: Some("See you then"),
      status: CoachingSessionRequestStatus.Accepted,
      coaching_session_id: Some("s-1"),
    });
    expect(created_at.toMillis()).toBe(Date.parse(RAW.created_at));
  });

  it.each(["note", "answer_note", "coaching_session_id"])("reads a null or missing %s as None", (field) => {
    expect(parseCoachingSessionRequest({ ...RAW, [field]: null })).toMatchObject(Some({ [field]: None }));
    expect(parseCoachingSessionRequest({ ...RAW, [field]: undefined })).toMatchObject(Some({ [field]: None }));
  });

  it.each([
    ["null", null],
    ["missing", undefined],
    ["text", "sr-1"],
    ["an unknown status", { ...RAW, status: "paused" }],
    ["no id", { ...RAW, id: undefined }],
    ["no start", { ...RAW, requested_start: null }],
    ["a length that isn't a number", { ...RAW, duration_minutes: "45" }],
  ])("reads %s as None", (_, raw) => {
    expect(parseCoachingSessionRequest(raw)).toEqual(None);
  });

  it("drops only the unreadable item from a list", () => {
    const list = parseCoachingSessionRequests([RAW, { ...RAW, id: "sr-2", status: "paused" }, { ...RAW, id: "sr-3" }]);
    expect(list.map((r) => r.id)).toEqual(["sr-1", "sr-3"]);
  });
});

describe("coachingSessionRequestFailureOf", () => {
  const refused = (data: unknown) =>
    new EntityApiError("POST", "/x", Object.assign(new Error("no"), { isAxiosError: true, response: { status: 409, data } }));

  it.each([
    ["inside_notice_period", CoachingSessionRequestFailure.InsideNoticePeriod],
    ["session_request_not_pending", CoachingSessionRequestFailure.NotPending],
    ["requested_start_in_past", CoachingSessionRequestFailure.RequestedStartInPast],
    ["requested_time_passed", CoachingSessionRequestFailure.RequestedTimePassed],
    ["participant_not_a_member", CoachingSessionRequestFailure.ParticipantNotAMember],
    ["invalid_session_request", CoachingSessionRequestFailure.Invalid],
    ["brand_new", CoachingSessionRequestFailure.Other],
  ])("reads %s", (reason, failure) => {
    expect(coachingSessionRequestFailureOf(refused({ details: { reason } }))).toBe(failure);
  });

  it("reads an error with no reason as Other", () => {
    expect(coachingSessionRequestFailureOf(new Error("inside_notice_period"))).toBe(CoachingSessionRequestFailure.Other);
  });
});
