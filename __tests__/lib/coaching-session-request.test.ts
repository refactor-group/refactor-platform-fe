import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import {
  coachingSessionRequestFailedMessage,
  coachingSessionRequestText,
  earliestRequestStart,
  openRequests,
  requestableCoaches,
  sessionRequestInterruption,
  sessionRequestHint,
  shownCoachingSessionRequest,
} from "@/lib/coaching-session-request";
import { RequestAction } from "@/lib/request-sending";
import { RelationshipKind } from "@/types/coaching-relationship";
import { CoachingSessionRequestFailure, CoachingSessionRequestStatus } from "@/types/coaching-session-request";
import { None, type Option, Some } from "@/types/option";
import { RelationshipRole } from "@/types/relationship-role";
import {
  COACH_VIEWER,
  COACHEE_VIEWER,
  createMockCoachingSessionRequest as request,
  createMockRelationship,
} from "../test-utils";

const ZONE = "America/Chicago";
const at = (iso: string) => DateTime.fromISO(iso, { zone: ZONE });
const START = at("2026-01-08T15:00");
const NOW = START.minus({ days: 3 });

type Relationship = ReturnType<typeof createMockRelationship>;
const relationship = (overrides: Partial<Relationship> = {}) =>
  createMockRelationship({
    viewer: COACHEE_VIEWER,
    reschedule_notice_hours: Some(24),
    default_coaching_session_duration_minutes: Some(60),
    ...overrides,
  });

describe("requestableCoaches", () => {
  const coachesFor = (overrides: Partial<Relationship> = {}) => requestableCoaches([relationship(overrides)], "user-2");

  it("has the coach of someone coached here", () => {
    expect(coachesFor()).toMatchObject([{ relationshipId: "rel-1", coach: { first_name: "Jim" }, minutes: 60, noticeHours: 24 }]);
  });

  it.each<[string, Partial<Relationship>]>([
    ["the relationship is between colleagues", { kind: RelationshipKind.Colleague }],
    ["the viewer coaches", { viewer: { ...COACHEE_VIEWER, role: RelationshipRole.Coach } }],
    ["the viewer may schedule", { viewer: { ...COACHEE_VIEWER, can_schedule_sessions: true } }],
    ["the viewer isn't in it", { viewer: null }],
    ["scheduling is blocked", { scheduling_blocked_by: "user-1" }],
    ["the notice period isn't known", { reschedule_notice_hours: None }],
    ["the default length isn't known", { default_coaching_session_duration_minutes: None }],
  ])("has none when %s", (_, overrides) => {
    expect(coachesFor(overrides)).toEqual([]);
  });
});

describe("sessionRequestHint", () => {
  const PASSED = Some("That time has passed. Choose a later one.");

  it.each<[string, Option<DateTime>, number, Option<string>]>([
    ["nothing picked", None, 24, Some("Choose a date and time.")],
    ["a past time", Some(NOW.minus({ minutes: 1 })), 24, PASSED],
    ["now, with no notice", Some(NOW), 0, PASSED],
    ["a minute from now, with no notice", Some(NOW.plus({ minutes: 1 })), 0, None],
    ["a minute inside the notice", Some(NOW.plus({ hours: 23, minutes: 59 })), 24, Some("Choose a time at least 24 hours from now.")],
    ["exactly the notice", Some(NOW.plus({ hours: 24 })), 24, None],
    ["past the notice", Some(NOW.plus({ hours: 24, minutes: 1 })), 24, None],
    ["inside two days", Some(NOW.plus({ hours: 47 })), 48, Some("Choose a time at least 2 days from now.")],
  ])("for %s", (_, picked, noticeHours, hint) => {
    expect(sessionRequestHint(picked, noticeHours, NOW)).toEqual(hint);
  });

  it("counts elapsed hours across a daylight saving change", () => {
    // Clocks go forward on March 8, 2026.
    expect(earliestRequestStart(24, at("2026-03-07T14:00")).toISO()).toBe("2026-03-08T15:00:00.000-05:00");
  });
});

describe("openRequests", () => {
  it("keeps the pending ones still ahead, oldest first", () => {
    const created = (day: number) => ({ created_at: DateTime.fromISO(`2026-01-0${day}T15:00:00Z`) });
    const requests = [
      request({ id: "newer", ...created(4) }),
      request({ id: "older", ...created(2) }),
      request({ id: "passed", requested_start: "2026-01-05T20:59:00" }),
      request({ id: "starting now", requested_start: "2026-01-05T21:00:00" }),
      request({ id: "a minute ahead", requested_start: "2026-01-05T21:01:00", ...created(3) }),
      ...Object.values(CoachingSessionRequestStatus)
        .filter((status) => status !== CoachingSessionRequestStatus.Pending)
        .map((status) => request({ id: status, status })),
    ];
    expect(openRequests(requests, NOW).map((r) => r.id)).toEqual(["older", "a minute ahead", "newer"]);
  });
});

describe("shownCoachingSessionRequest", () => {
  const asCoachee = { relationship: relationship(), userId: "user-2" };
  const asCoach = { relationship: relationship({ viewer: COACH_VIEWER }), userId: "user-1" };
  const shownTo = (viewer: typeof asCoach, status: CoachingSessionRequestStatus, now = NOW) => {
    const shown = shownCoachingSessionRequest({ ...viewer, request: request({ status }), now });
    return shown.some ? [shown.val.kind, shown.val.other.first_name] : [];
  };

  it.each([
    [CoachingSessionRequestStatus.Pending, ["waiting", "Jim"], ["toReview", "Caleb"]],
    [CoachingSessionRequestStatus.Accepted, ["accepted", "Jim"], []],
    [CoachingSessionRequestStatus.Declined, ["declined", "Jim"], []],
    [CoachingSessionRequestStatus.Lapsed, ["scheduledInstead", "Jim"], []],
    [CoachingSessionRequestStatus.Withdrawn, [], []],
  ])("%s, to the requester and to the coach", (status, requester, coach) => {
    expect(shownTo(asCoachee, status)).toEqual(requester);
    expect(shownTo(asCoach, status)).toEqual(coach);
  });

  it("shows a pending request to no one once its time comes", () => {
    for (const viewer of [asCoachee, asCoach]) {
      expect(shownTo(viewer, CoachingSessionRequestStatus.Pending, START)).toEqual([]);
    }
  });

  it("doesn't ask someone who may not schedule to review", () => {
    expect(shownTo({ ...asCoach, relationship: relationship() }, CoachingSessionRequestStatus.Pending)).toEqual([]);
  });
});

describe("coachingSessionRequestText", () => {
  const [jim, caleb] = relationship().participants;

  it.each([
    ["toReview", caleb, None, "Caleb asked for a session on Thu, Jan 8 at 3:00\u00a0PM."],
    ["waiting", jim, None, "You asked for a session on Thu, Jan 8 at 3:00\u00a0PM. Waiting for Jim."],
    ["accepted", jim, None, "Jim scheduled your session for Thu, Jan 8 at 3:00\u00a0PM, as you asked."],
    ["accepted", jim, Some("2026-01-08T21:00:00.000"), "Jim scheduled your session for Thu, Jan 8 at 3:00\u00a0PM, as you asked."],
    ["accepted", jim, Some("2026-01-09T16:00:00"), "Jim scheduled a session for Fri, Jan 9 at 10:00\u00a0AM instead."],
    ["declined", jim, None, "Jim declined your request for a session on Thu, Jan 8 at 3:00\u00a0PM."],
    ["scheduledInstead", jim, Some("2026-01-09T16:00:00"), "Jim scheduled a session for Fri, Jan 9 at 10:00\u00a0AM instead."],
    ["scheduledInstead", jim, None, "Jim scheduled a session at another time instead."],
  ] as const)("%s", (kind, other, sessionStart, text) => {
    expect(coachingSessionRequestText({ kind, request: request(), other }, ZONE, sessionStart)).toBe(text);
  });
});

describe("coachingSessionRequestFailedMessage", () => {
  const { Create, Withdraw, Accept, Decline } = RequestAction;
  const Failure = CoachingSessionRequestFailure;

  it.each([
    [Failure.InsideNoticePeriod, "That time is too soon. Choose a later one."],
    [Failure.NotPending, "This request is no longer open."],
    [Failure.RequestedStartInPast, "Choose a time in the future."],
    [Failure.RequestedTimePassed, "That time has already passed."],
  ])("explains %s whatever was sent", (reason, message) => {
    for (const action of [Create, Withdraw, Accept, Decline]) {
      expect(coachingSessionRequestFailedMessage(action, reason)).toBe(message);
    }
  });

  it.each([
    [Create, "Couldn't send your request · Try again"],
    [Withdraw, "Couldn't withdraw your request · Try again"],
    [Accept, "Couldn't schedule the session · Try again"],
    [Decline, "Couldn't decline the request · Try again"],
  ])("offers another try when %s fails otherwise", (action, message) => {
    for (const reason of [Failure.Other, Failure.Invalid, Failure.ParticipantNotAMember]) {
      expect(coachingSessionRequestFailedMessage(action, reason)).toBe(message);
    }
  });
});

describe("sessionRequestInterruption", () => {
  const caleb = relationship().participants[1];
  const toReview = (overrides = {}) => ({ kind: "toReview" as const, request: request(overrides), other: caleb });

  it.each([
    ["replaced", [toReview({ id: "sr-2" })], NOW, "Caleb changed this request."],
    ["replaced after its time came", [toReview({ id: "sr-2" })], START, "Caleb changed this request."],
    ["gone as its time comes", [], START, "That time has already passed."],
    ["gone", [], NOW, "This request is no longer open."],
    ["gone, beside someone else's", [toReview({ id: "sr-9", coaching_relationship_id: "rel-9" })], NOW, "This request is no longer open."],
  ])("when it's %s", (_, left, now, message) => {
    expect(sessionRequestInterruption(toReview(), left, now)).toBe(message);
  });
});
