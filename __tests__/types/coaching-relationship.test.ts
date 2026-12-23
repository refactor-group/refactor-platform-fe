import { describe, it, expect } from "vitest";
import { parseCoachingRelationship, sortRelationshipsByParticipantName } from "@/types/coaching-relationship";
import { transformCoachingSession } from "@/types/coaching-session";
import { None, Some } from "@/types/option";
import { createMockRelationship } from "../test-utils";

describe("sortRelationshipsByParticipantName", () => {
  const coachId = "user-coach";

  it("sorts by coachee full name when the user is the coach", () => {
    const unsorted = [
      createMockRelationship({ id: "r-1", coach_id: coachId }, { coachee: { first_name: "Zoe", last_name: "Zimmerman" } }),
      createMockRelationship({ id: "r-2", coach_id: coachId }, { coachee: { first_name: "Alice", last_name: "Anderson" } }),
      createMockRelationship({ id: "r-3", coach_id: coachId }, { coachee: { first_name: "Mike", last_name: "Miller" } }),
    ];

    const sorted = sortRelationshipsByParticipantName(unsorted, coachId);

    expect(sorted.map((r) => r.id)).toEqual(["r-2", "r-3", "r-1"]);
  });

  it("sorts by coach full name when the user is the coachee", () => {
    const coacheeId = "user-coachee";
    const unsorted = [
      createMockRelationship({ id: "r-1", coachee_id: coacheeId, coach_id: "other-1" }, { coach: { first_name: "Zach", last_name: "Zeller" } }),
      createMockRelationship({ id: "r-2", coachee_id: coacheeId, coach_id: "other-2" }, { coach: { first_name: "Beth", last_name: "Brown" } }),
    ];

    const sorted = sortRelationshipsByParticipantName(unsorted, coacheeId);

    expect(sorted.map((r) => r.id)).toEqual(["r-2", "r-1"]);
  });

  it("is case-insensitive via localeCompare", () => {
    const unsorted = [
      createMockRelationship({ id: "r-lower", coach_id: coachId }, { coachee: { first_name: "bob", last_name: "brown" } }),
      createMockRelationship({ id: "r-upper", coach_id: coachId }, { coachee: { first_name: "Alice", last_name: "Anderson" } }),
    ];

    const sorted = sortRelationshipsByParticipantName(unsorted, coachId);

    expect(sorted.map((r) => r.id)).toEqual(["r-upper", "r-lower"]);
  });

  it("does not mutate the input array", () => {
    const input = [
      createMockRelationship({ id: "r-1", coach_id: coachId }, { coachee: { first_name: "Zoe" } }),
      createMockRelationship({ id: "r-2", coach_id: coachId }, { coachee: { first_name: "Alice" } }),
    ];
    const originalOrder = input.map((r) => r.id);

    sortRelationshipsByParticipantName(input, coachId);

    expect(input.map((r) => r.id)).toEqual(originalOrder);
  });

  it("returns an empty array when given an empty array", () => {
    expect(sortRelationshipsByParticipantName([], coachId)).toEqual([]);
  });
});

describe.each(["reschedule_notice_hours", "default_coaching_session_duration_minutes"] as const)("%s", (field) => {
  const { [field]: _parsed, ...wire } = createMockRelationship();

  it.each([
    ["a number", { ...wire, [field]: 24 }, Some(24)],
    ["zero", { ...wire, [field]: 0 }, Some(0)],
    ["null", { ...wire, [field]: null }, None],
    ["text", { ...wire, [field]: "24" }, None],
    ["missing", wire, None],
  ])("reads %s, on its own and inside a session", (_, raw, expected) => {
    expect(parseCoachingRelationship(raw)[field]).toEqual(expected);
    const session = transformCoachingSession({ relationship: raw, participants: raw.participants });
    expect(session.relationship?.[field]).toEqual(expected);
  });
});

describe("parseCoachingRelationship", () => {
  const wire = () => {
    const raw = JSON.parse(JSON.stringify(createMockRelationship({ coach_id: "c", coachee_id: "e" })));
    for (const p of raw.participants) delete p.timezone;
    return raw;
  };

  it("accepts a relationship with both seats among its participants", () => {
    const raw = wire();
    expect(parseCoachingRelationship(raw)).toEqual({
      ...raw,
      participants: raw.participants.map((p: object) => ({ ...p, timezone: None })),
    });
  });

  it("reads each participant's zone when the backend sends it", () => {
    const raw = wire();
    raw.participants[1].timezone = "Europe/London";
    const [coach, coachee] = parseCoachingRelationship(raw).participants;
    expect(coach.timezone).toEqual(None);
    expect(coachee.timezone).toEqual(Some("Europe/London"));
  });

  it("treats a zone it can't read as unknown", () => {
    const raw = wire();
    raw.participants[0].timezone = "";
    raw.participants[1].timezone = "Europe/Londn";
    const [coach, coachee] = parseCoachingRelationship(raw).participants;
    expect(coach.timezone).toEqual(None);
    expect(coachee.timezone).toEqual(None);
  });

  it("rejects the old shape, with names and no participants", () => {
    const { participants: _participants, ...rest } = wire();
    const old = { ...rest, coach_first_name: "Jim", coach_last_name: "Hodapp", coachee_first_name: "Caleb", coachee_last_name: "Bourg" };
    expect(() => parseCoachingRelationship(old)).toThrow();
  });

  it("rejects participants that don't hold both seats", () => {
    const raw = wire();
    raw.participants[1].id = "someone-else";
    expect(() => parseCoachingRelationship(raw)).toThrow();
  });
});
