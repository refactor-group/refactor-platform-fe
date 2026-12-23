import { describe, expect, it } from "vitest";
import { DateTime } from "ts-luxon";
import type { ShownCoachingSessionRequest } from "@/lib/coaching-session-request";
import { cardView, type GridCard } from "@/lib/week-grid/card";
import { type FilterPerson, PersonGroup } from "@/lib/week-grid/filter";
import { groupByDay, nowLineIndex, weekOf } from "@/lib/week-grid/week";
import { hasVisibleItems, requestCards, sublineFor, type WeekItem, weekItemId } from "@/lib/week-grid/week-item";
import type { CoachingSessionRequest } from "@/types/coaching-session-request";
import { None, Some } from "@/types/option";
import { createMockCoachingSessionRequest, createMockEnrichedSession, createMockRelationship } from "../../test-utils";

const ZONE = "America/Chicago";
// Thursday, noon in Chicago.
const NOW = DateTime.fromISO("2026-01-08T18:00:00Z");
const WEEK = weekOf(0, NOW, ZONE);
const [JIM] = createMockRelationship().participants;
const SAM: FilterPerson = { userId: "u-sam", fullName: "Sam Ruiz", relationshipIds: ["rel-sam"], group: PersonGroup.Active };

const shown = (
  overrides: Partial<CoachingSessionRequest> = {},
  kind: ShownCoachingSessionRequest["kind"] = "waiting"
): ShownCoachingSessionRequest => ({ kind, request: createMockCoachingSessionRequest(overrides), other: JIM });

const session = (id: string, date: string, dimmed = false): GridCard => ({
  kind: "session",
  ...cardView(createMockEnrichedSession({ id, date }), { viewerId: "coachee-1", now: NOW, timezone: ZONE }),
  dimmed,
  highlighted: false,
});

const daysOf = (items: WeekItem[]) => groupByDay(items, (item) => item.start, WEEK, NOW);
const idsByDay = (items: WeekItem[]) => daysOf(items).map((d) => d.items.map(weekItemId));

describe("requestCards", () => {
  it("keeps the requests still waiting for an answer", () => {
    const all = (["toReview", "waiting", "accepted", "declined", "scheduledInstead"] as const).map((kind) =>
      shown({ id: kind }, kind)
    );
    expect(requestCards(all, ZONE, None).map(weekItemId)).toEqual(["toReview", "waiting"]);
  });

  it("puts a request near midnight on its day in the viewer's zone", () => {
    // 11:30 PM on Thursday in Chicago, already Friday in UTC.
    const late = [shown({ requested_start: "2026-01-09T05:30:00" })];
    expect(idsByDay(requestCards(late, ZONE, None))).toEqual([[], [], [], ["sr-1"], [], [], []]);
    expect(idsByDay(requestCards(late, "Europe/Lisbon", None))[3]).toEqual(["sr-1"]);
    expect(requestCards(late, "Europe/Lisbon", None)[0].start.toFormat("ccc HH:mm")).toBe("Fri 05:30");
  });

  it("dims a request outside the people filter", () => {
    const requests = [shown(), shown({ id: "sr-sam", coaching_relationship_id: "rel-sam" })];
    expect(requestCards(requests, ZONE, Some(SAM)).map((c) => c.dimmed)).toEqual([true, false]);
    expect(requestCards(requests, ZONE, None).map((c) => c.dimmed)).toEqual([false, false]);
  });
});

describe("a day holding both", () => {
  const items = [
    session("late", "2026-01-08T22:00:00"),
    session("early", "2026-01-08T15:00:00"),
    ...requestCards([shown()], ZONE, None),
  ];

  it("orders them by start", () => {
    expect(idsByDay(items)[3]).toEqual(["early", "sr-1", "late"]);
  });

  it("puts the now line above a request still ahead", () => {
    const thursday = daysOf(items)[3].items;
    expect(nowLineIndex(thursday, (item) => item.start, NOW)).toBe(1);
  });

  it("counts only sessions, in the week and today", () => {
    expect(sublineFor(daysOf(items), true)).toBe("2 sessions · 2 today");
    expect(sublineFor(daysOf(items), false)).toBe("2 sessions");
    expect(sublineFor(daysOf(requestCards([shown()], ZONE, None)), true)).toBe("0 sessions");
  });
});

describe("hasVisibleItems", () => {
  it.each<[string, WeekItem[], boolean]>([
    ["nothing", [], false],
    ["a request", requestCards([shown()], ZONE, None), true],
    ["a dimmed request", requestCards([shown()], ZONE, Some(SAM)), false],
    ["a dimmed session", [session("s", "2026-01-08T15:00:00", true)], false],
    ["a dimmed session and a visible request", [session("s", "2026-01-08T15:00:00", true), ...requestCards([shown()], ZONE, None)], true],
  ])("with %s", (_, items, visible) => {
    expect(hasVisibleItems(daysOf(items))).toBe(visible);
  });
});
